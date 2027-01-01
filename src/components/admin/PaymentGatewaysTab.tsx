import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  Check,
  CheckCircle2,
  Copy,
  CreditCard,
  Edit3,
  ExternalLink,
  EyeOff,
  Globe,
  Landmark,
  Layers,
  Link2,
  Mail,
  Plus,
  RefreshCw,
  RotateCcw,
  Save,
  ShieldAlert,
  ShieldCheck,
  Trash2,
  Wallet,
  X,
  Zap,
} from 'lucide-react';
import { siteFetch } from '../../context/SiteAccessContext.tsx';
import type {
  ConfiguredPaymentGatewayDto,
  ConfiguredPaymentLinkDto,
  GatewaySwitchesDto,
  PlatformSettingsDto,
  StoredPaymentGatewaysConfig,
} from '../../types/access.ts';
import type { PaymentRailOptionDto, PaymentRailsCatalogDto } from '../../types/management.ts';

export interface PaymentGatewaysTabProps {
  platformDraft: PlatformSettingsDto;
  saving: boolean;
  webhookInfo: { webhookUrl: string; webhookSecret: string } | null;
  showWebhookSecret: boolean;
  onToggleShowWebhookSecret: () => void;
  onSavePlatformDraft: (patch: Partial<PlatformSettingsDto>) => Promise<void>;
  onRotateWebhookSecret: () => Promise<void>;
  onOpenAllFeatures: () => void;
  onOpenPackages: () => void;
  getToken: (forceRefresh?: boolean) => Promise<string | null>;
}

const DEFAULT_SWITCHES: GatewaySwitchesDto = {
  cryptoEnabled: true,
  automaticLinksEnabled: true,
  manualEnabled: true,
  stripeEnabled: true,
  hideSamplePlaceholders: false,
};

type CreateMode = 'crypto' | 'manual' | 'auto_link' | 'manual_link';

interface RailPresetTemplate {
  title: string;
  category: 'crypto' | 'manual';
  label: string;
  assetOrMethod: string;
  network: string;
  destinationHint: string;
  accountName: string;
  routingOrSwift: string;
  referenceLabel: string;
  referenceHint: string;
  instructions: string;
  autoVerifySupported: boolean;
}

const QUICK_PRESETS: RailPresetTemplate[] = [
  {
    title: 'Binance Pay ID',
    category: 'crypto',
    label: 'Binance Pay (Instant Zero-Fee UID)',
    assetOrMethod: 'USDT / USDC',
    network: 'Binance Pay',
    destinationHint: 'Your Binance Pay ID (e.g. 284910293)',
    accountName: '',
    routingOrSwift: '',
    referenceLabel: 'Binance Pay Order / Tx ID *',
    referenceHint: 'e.g. BP-2948102948',
    instructions: 'Open Binance App -> Pay -> Send to the Pay ID above, then paste your Binance Pay Order ID.',
    autoVerifySupported: false,
  },
  {
    title: 'Bybit Pay UID',
    category: 'crypto',
    label: 'Bybit Internal Transfer / Pay UID',
    assetOrMethod: 'USDT',
    network: 'Bybit Pay UID',
    destinationHint: 'Your Bybit UID (e.g. 10492817)',
    accountName: '',
    routingOrSwift: '',
    referenceLabel: 'Bybit Internal Transfer ID *',
    referenceHint: 'e.g. BYB-88412039',
    instructions: 'Send USDT via Bybit Internal Transfer using the UID above and submit the transfer reference.',
    autoVerifySupported: false,
  },
  {
    title: 'USDT (BEP-20 BSC)',
    category: 'crypto',
    label: 'USDT (BNB Smart Chain BEP-20)',
    assetOrMethod: 'USDT',
    network: 'BEP-20 (BSC)',
    destinationHint: '0x Your BEP-20 Wallet Address',
    accountName: '',
    routingOrSwift: '',
    referenceLabel: 'BSC Tx Hash *',
    referenceHint: '0x...',
    instructions: 'Send exact USDT amount over BNB Smart Chain (BEP-20) and paste the 0x transaction hash.',
    autoVerifySupported: false,
  },
  {
    title: 'TON Wallet',
    category: 'crypto',
    label: 'TON / USDT (TON Network)',
    assetOrMethod: 'TON / USDT',
    network: 'TON Mainnet',
    destinationHint: 'UQ... or EQ... TON Address',
    accountName: '',
    routingOrSwift: '',
    referenceLabel: 'TON Transaction Hash / Memo *',
    referenceHint: 'TON tx hash or comment memo',
    instructions: 'Transfer via TON Mainnet to the address above and submit the transaction hash.',
    autoVerifySupported: false,
  },
  {
    title: 'PayPal Direct',
    category: 'manual',
    label: 'PayPal Direct Transfer',
    assetOrMethod: 'PayPal USD / EUR',
    network: 'PayPal Global',
    destinationHint: 'payments@yourdomain.com or @yourhandle',
    accountName: 'Your Business / Account Name',
    routingOrSwift: 'Friends/Business Transfer',
    referenceLabel: 'PayPal Transaction ID *',
    referenceHint: 'e.g. 8X291048AB39201',
    instructions: 'Include your registered login email in the PayPal note and submit your PayPal Transaction ID.',
    autoVerifySupported: false,
  },
  {
    title: 'Local / Mobile Wallet',
    category: 'manual',
    label: 'Local Bank / Mobile Wallet (bKash / Nagad / UPI / Revolut)',
    assetOrMethod: 'Local / Mobile Money',
    network: 'Regional Instant Transfer',
    destinationHint: '+1 / +44 / +880 Wallet Number or Handle',
    accountName: 'Account Holder Name',
    routingOrSwift: 'Wallet Provider & Country',
    referenceLabel: 'Mobile Transfer Reference / TrxID *',
    referenceHint: 'e.g. TRX9948102',
    instructions: 'Send the exact USD equivalent using today’s rate and submit the Mobile Wallet TrxID.',
    autoVerifySupported: false,
  },
];

function isSafeHttpsLink(raw: string): boolean {
  try {
    const parsed = new URL(raw.trim());
    return (
      parsed.protocol === 'https:' ||
      (parsed.protocol === 'http:' &&
        (parsed.hostname === 'localhost' || parsed.hostname === '127.0.0.1'))
    );
  } catch {
    return false;
  }
}

export const PaymentGatewaysTab: React.FC<PaymentGatewaysTabProps> = ({
  platformDraft,
  saving,
  webhookInfo,
  showWebhookSecret,
  onToggleShowWebhookSecret,
  onSavePlatformDraft,
  onRotateWebhookSecret,
  onOpenAllFeatures,
  onOpenPackages,
  getToken,
}) => {
  const [catalog, setCatalog] = useState<PaymentRailsCatalogDto | null>(null);
  const [catalogLoading, setCatalogLoading] = useState(true);
  const [localError, setLocalError] = useState<string | null>(null);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);

  // Inline editor state for any existing built-in or custom gateway rail
  const [editingRailId, setEditingRailId] = useState<string | null>(null);
  const [editForm, setEditForm] = useState<ConfiguredPaymentGatewayDto | null>(null);

  // Unified Add Anything New form state
  const [createMode, setCreateMode] = useState<CreateMode>('crypto');
  const [newRailForm, setNewRailForm] = useState({
    label: '',
    assetOrMethod: 'USDT',
    network: 'Binance Pay / TRC-20 / BEP-20',
    destination: '',
    accountName: '',
    routingOrSwift: '',
    referenceLabel: 'Transaction / Pay Order ID *',
    referenceHint: 'Paste TxID or Order Reference',
    instructions: '',
    autoVerifySupported: false,
  });
  const [newLinkForm, setNewLinkForm] = useState({
    label: '',
    provider: '',
    url: '',
    instructions: '',
  });

  const loadFullCatalog = useCallback(async () => {
    setCatalogLoading(true);
    try {
      const token = await getToken();
      if (!token) return;
      const res = await siteFetch('/api/admin/payment-gateways/catalog', {
        headers: { Authorization: `Bearer ${token}` },
      });
      if (res.ok) {
        const json = (await res.json()) as PaymentRailsCatalogDto;
        setCatalog(json);
      }
    } catch {
      // non-fatal; falls back cleanly to existing catalog state
    } finally {
      setCatalogLoading(false);
    }
  }, [getToken]);

  useEffect(() => {
    loadFullCatalog();
  }, [loadFullCatalog, platformDraft.updatedAt]);

  const currentGatewaysConfig: StoredPaymentGatewaysConfig = useMemo(
    () => ({
      switches: {
        ...DEFAULT_SWITCHES,
        ...(platformDraft.paymentGateways?.switches || catalog?.switches || {}),
      },
      rails: Array.isArray(platformDraft.paymentGateways?.rails)
        ? platformDraft.paymentGateways!.rails
        : [],
    }),
    [platformDraft.paymentGateways, catalog?.switches]
  );

  const cryptoRails: PaymentRailOptionDto[] = catalog?.cryptoRails ?? [];
  const manualRails: PaymentRailOptionDto[] = catalog?.manualRails ?? [];

  const stats = useMemo(() => {
    const all = [...cryptoRails, ...manualRails];
    const sampleCount = all.filter((r) => r.isPlaceholderSample).length;
    const realCount = all.filter((r) => !r.isPlaceholderSample).length;
    const activeCrypto = cryptoRails.filter((r) => r.enabled !== false).length;
    const activeManual = manualRails.filter((r) => r.enabled !== false).length;
    return { sampleCount, realCount, activeCrypto, activeManual };
  }, [cryptoRails, manualRails]);

  const handleCopy = (key: string, value: string) => {
    navigator.clipboard?.writeText(value).catch(() => {});
    setCopiedKey(key);
    setTimeout(() => setCopiedKey((prev) => (prev === key ? null : prev)), 1800);
  };

  const handleToggleSwitch = async (key: keyof GatewaySwitchesDto) => {
    setLocalError(null);
    const nextSwitches: GatewaySwitchesDto = {
      ...currentGatewaysConfig.switches,
      [key]: !currentGatewaysConfig.switches[key],
    };
    await onSavePlatformDraft({
      paymentGateways: {
        ...currentGatewaysConfig,
        switches: nextSwitches,
      },
    });
  };

  const handleToggleRailEnabled = async (rail: PaymentRailOptionDto) => {
    setLocalError(null);
    const existingIdx = currentGatewaysConfig.rails.findIndex((r) => r.id === rail.id);
    const nextEnabled = rail.enabled === false;
    let nextRails: ConfiguredPaymentGatewayDto[];
    if (existingIdx >= 0) {
      nextRails = currentGatewaysConfig.rails.map((r) =>
        r.id === rail.id ? { ...r, enabled: nextEnabled } : r
      );
    } else {
      nextRails = [
        ...currentGatewaysConfig.rails,
        {
          id: rail.id,
          category: rail.category === 'manual' ? 'manual' : 'crypto',
          label: rail.label,
          assetOrMethod: rail.assetOrMethod,
          network: rail.network,
          destination: rail.destination,
          accountName: rail.accountName || '',
          routingOrSwift: rail.routingOrSwift || '',
          referenceLabel: rail.referenceLabel,
          referenceHint: rail.referenceHint,
          instructions: rail.instructions,
          autoVerifySupported: rail.autoVerifySupported,
          enabled: nextEnabled,
          isCustom: Boolean(rail.isCustom),
        },
      ];
    }
    await onSavePlatformDraft({
      paymentGateways: {
        ...currentGatewaysConfig,
        rails: nextRails,
      },
    });
  };

  const startEditingRail = (rail: PaymentRailOptionDto) => {
    setLocalError(null);
    setEditingRailId(rail.id);
    setEditForm({
      id: rail.id,
      category: rail.category === 'manual' ? 'manual' : 'crypto',
      label: rail.label,
      assetOrMethod: rail.assetOrMethod,
      network: rail.network,
      destination: rail.destination,
      accountName: rail.accountName || '',
      routingOrSwift: rail.routingOrSwift || '',
      referenceLabel: rail.referenceLabel,
      referenceHint: rail.referenceHint,
      instructions: rail.instructions,
      autoVerifySupported: rail.autoVerifySupported,
      enabled: rail.enabled !== false,
      isCustom: Boolean(rail.isCustom),
    });
  };

  const handleSaveEditedRail = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editForm) return;
    if (!editForm.label.trim() || !editForm.destination.trim()) {
      setLocalError('Gateway label and destination wallet/account ID are required.');
      return;
    }
    setLocalError(null);
    const cleaned: ConfiguredPaymentGatewayDto = {
      ...editForm,
      label: editForm.label.trim(),
      assetOrMethod: editForm.assetOrMethod.trim() || editForm.label.trim(),
      network: editForm.network.trim() || 'Direct',
      destination: editForm.destination.trim(),
      accountName: editForm.accountName?.trim() || '',
      routingOrSwift: editForm.routingOrSwift?.trim() || '',
      referenceLabel: editForm.referenceLabel.trim() || 'Transaction / Reference ID *',
      referenceHint: editForm.referenceHint.trim() || 'Enter transaction or reference ID',
      instructions: editForm.instructions.trim(),
    };
    const exists = currentGatewaysConfig.rails.some((r) => r.id === cleaned.id);
    const nextRails = exists
      ? currentGatewaysConfig.rails.map((r) => (r.id === cleaned.id ? cleaned : r))
      : [...currentGatewaysConfig.rails, cleaned];

    setEditingRailId(null);
    setEditForm(null);
    await onSavePlatformDraft({
      paymentGateways: {
        ...currentGatewaysConfig,
        rails: nextRails,
      },
    });
  };

  const handleDeleteOrResetRail = async (rail: PaymentRailOptionDto) => {
    setLocalError(null);
    const nextRails = currentGatewaysConfig.rails.filter((r) => r.id !== rail.id);
    if (editingRailId === rail.id) {
      setEditingRailId(null);
      setEditForm(null);
    }
    await onSavePlatformDraft({
      paymentGateways: {
        ...currentGatewaysConfig,
        rails: nextRails,
      },
    });
  };

  const applyPreset = (preset: RailPresetTemplate) => {
    setCreateMode(preset.category);
    setNewRailForm({
      label: preset.label,
      assetOrMethod: preset.assetOrMethod,
      network: preset.network,
      destination: '',
      accountName: preset.accountName,
      routingOrSwift: preset.routingOrSwift,
      referenceLabel: preset.referenceLabel,
      referenceHint: preset.referenceHint,
      instructions: preset.instructions,
      autoVerifySupported: preset.autoVerifySupported,
    });
    setLocalError(null);
  };

  const handleCreateNewGateway = async (e: React.FormEvent) => {
    e.preventDefault();
    setLocalError(null);

    if (createMode === 'auto_link' || createMode === 'manual_link') {
      if (!newLinkForm.label.trim() || !isSafeHttpsLink(newLinkForm.url)) {
        setLocalError('Enter a payment link label and a valid https:// URL.');
        return;
      }
      const mode = createMode === 'auto_link' ? 'automatic' : 'manual';
      const newLink: ConfiguredPaymentLinkDto = {
        id: `${mode}_${Date.now().toString(36)}`,
        label: newLinkForm.label.trim().slice(0, 64),
        provider:
          newLinkForm.provider.trim().slice(0, 48) ||
          (mode === 'automatic' ? 'Auto Checkout' : 'Manual Link'),
        url: newLinkForm.url.trim(),
        instructions: newLinkForm.instructions.trim().slice(0, 220),
        mode,
        enabled: true,
        autoEmailLoginDetails: mode === 'automatic',
      };
      setNewLinkForm({ label: '', provider: '', url: '', instructions: '' });
      await onSavePlatformDraft(
        mode === 'automatic'
          ? { automaticPaymentLinks: [...(platformDraft.automaticPaymentLinks || []), newLink] }
          : { manualPaymentLinks: [...(platformDraft.manualPaymentLinks || []), newLink] }
      );
      return;
    }

    if (!newRailForm.label.trim() || !newRailForm.destination.trim()) {
      setLocalError('Enter both the gateway name and your destination wallet / Pay ID / bank account.');
      return;
    }

    const customId = `custom_${createMode}_${Date.now().toString(36)}`;
    const newRail: ConfiguredPaymentGatewayDto = {
      id: customId,
      category: createMode,
      label: newRailForm.label.trim().slice(0, 72),
      assetOrMethod: newRailForm.assetOrMethod.trim().slice(0, 48) || newRailForm.label.trim().slice(0, 48),
      network: newRailForm.network.trim().slice(0, 48) || (createMode === 'crypto' ? 'Direct Crypto' : 'Manual Transfer'),
      destination: newRailForm.destination.trim().slice(0, 180),
      accountName: newRailForm.accountName.trim().slice(0, 90),
      routingOrSwift: newRailForm.routingOrSwift.trim().slice(0, 120),
      referenceLabel: newRailForm.referenceLabel.trim().slice(0, 64) || 'Transaction / Reference ID *',
      referenceHint: newRailForm.referenceHint.trim().slice(0, 100) || 'Paste transaction or order reference',
      instructions: newRailForm.instructions.trim().slice(0, 260),
      autoVerifySupported: createMode === 'crypto' && newRailForm.autoVerifySupported,
      enabled: true,
      isCustom: true,
      sortOrder: currentGatewaysConfig.rails.length + 10,
    };

    setNewRailForm({
      label: '',
      assetOrMethod: createMode === 'crypto' ? 'USDT' : 'Bank / Wallet',
      network: createMode === 'crypto' ? 'TRC-20 / BEP-20' : 'Instant Transfer',
      destination: '',
      accountName: '',
      routingOrSwift: '',
      referenceLabel: 'Transaction / Reference ID *',
      referenceHint: 'Paste TxID or Order Reference',
      instructions: '',
      autoVerifySupported: false,
    });

    await onSavePlatformDraft({
      paymentGateways: {
        ...currentGatewaysConfig,
        rails: [...currentGatewaysConfig.rails, newRail],
      },
    });
  };

  const handleToggleLink = async (kind: 'automatic' | 'manual', id: string) => {
    const list =
      kind === 'automatic'
        ? platformDraft.automaticPaymentLinks || []
        : platformDraft.manualPaymentLinks || [];
    const next = list.map((item) => (item.id === id ? { ...item, enabled: !item.enabled } : item));
    await onSavePlatformDraft(
      kind === 'automatic' ? { automaticPaymentLinks: next } : { manualPaymentLinks: next }
    );
  };

  const handleDeleteLink = async (kind: 'automatic' | 'manual', id: string) => {
    const list =
      kind === 'automatic'
        ? platformDraft.automaticPaymentLinks || []
        : platformDraft.manualPaymentLinks || [];
    const next = list.filter((item) => item.id !== id);
    await onSavePlatformDraft(
      kind === 'automatic' ? { automaticPaymentLinks: next } : { manualPaymentLinks: next }
    );
  };

  const renderRailCard = (rail: PaymentRailOptionDto) => {
    const isEditing = editingRailId === rail.id && editForm !== null;
    const isEnabled = rail.enabled !== false;
    const isSample = Boolean(rail.isPlaceholderSample);
    const hasAdminOverride = rail.source === 'admin';

    return (
      <div
        key={rail.id}
        className={`p-4 rounded-xl border transition-colors space-y-3 ${
          !isEnabled
            ? 'bg-[#06090F]/60 border-white/[0.06] opacity-70'
            : isSample
            ? 'bg-[#080C14] border-amber-500/35'
            : 'bg-[#080C14] border-white/[0.09]'
        }`}
      >
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="min-w-0 space-y-1">
            <div className="flex flex-wrap items-center gap-2 text-xs">
              <span className="font-semibold text-slate-100">{rail.label}</span>
              <span className="text-[11px] font-mono text-slate-400">
                {rail.assetOrMethod} · {rail.network}
              </span>
              {rail.autoVerifySupported && (
                <span className="text-[10px] font-mono text-emerald-300">· Auto-Verify</span>
              )}
              {rail.isCustom && (
                <span className="text-[10px] font-mono text-sky-300">· Custom</span>
              )}
            </div>

            <div className="flex items-center gap-2 text-[11px] font-mono">
              {isSample ? (
                <span className="inline-flex items-center gap-1 text-amber-300">
                  <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
                  Built-in Demo Placeholder — NOT your personal ID (click Edit ID to replace)
                </span>
              ) : rail.source === 'env' ? (
                <span className="inline-flex items-center gap-1 text-sky-300">
                  <ShieldCheck className="w-3.5 h-3.5 shrink-0" />
                  Configured via Server Environment
                </span>
              ) : (
                <span className="inline-flex items-center gap-1 text-emerald-300">
                  <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                  Your Real Admin-Saved ID
                </span>
              )}
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              disabled={saving}
              onClick={() => (isEditing ? setEditingRailId(null) : startEditingRail(rail))}
              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-sky-400/35 bg-sky-500/10 text-[11px] font-semibold text-sky-200 hover:bg-sky-500/20 whitespace-nowrap"
            >
              <Edit3 className="w-3 h-3" />
              {isEditing ? 'Close' : 'Edit ID'}
            </button>

            <button
              type="button"
              role="switch"
              aria-checked={isEnabled}
              disabled={saving}
              onClick={() => handleToggleRailEnabled(rail)}
              title={isEnabled ? 'Turn gateway OFF' : 'Turn gateway ON'}
              className={`relative inline-flex h-6 w-11 shrink-0 cursor-pointer items-center rounded-full border transition-colors ${
                isEnabled
                  ? 'bg-emerald-500 border-emerald-400'
                  : 'bg-white/[0.08] border-white/[0.15]'
              }`}
            >
              <span
                className={`inline-block h-4 w-4 transform rounded-full bg-white transition-transform ${
                  isEnabled ? 'translate-x-6' : 'translate-x-1'
                }`}
              />
            </button>

            {(rail.isCustom || hasAdminOverride) && (
              <button
                type="button"
                disabled={saving}
                onClick={() => handleDeleteOrResetRail(rail)}
                title={rail.isCustom ? 'Delete custom gateway' : 'Reset to default env/sample'}
                className="p-1.5 rounded-lg border border-rose-500/30 bg-rose-500/10 text-rose-300 hover:bg-rose-500/20"
              >
                {rail.isCustom ? <Trash2 className="w-3.5 h-3.5" /> : <RotateCcw className="w-3.5 h-3.5" />}
              </button>
            )}
          </div>
        </div>

        {!isEditing ? (
          <div className="space-y-1.5">
            <div className="flex items-center justify-between gap-2 p-2.5 rounded-lg bg-[#06090F] border border-white/[0.08]">
              <code className="text-[11px] font-mono text-sky-300 break-all">
                {rail.destination}
              </code>
              <button
                type="button"
                onClick={() => handleCopy(rail.id, rail.destination)}
                className="inline-flex items-center gap-1 px-2 py-1 rounded bg-white/[0.05] hover:bg-white/[0.1] text-[10px] font-mono text-slate-200 shrink-0"
              >
                {copiedKey === rail.id ? <Check className="w-3 h-3 text-emerald-400" /> : <Copy className="w-3 h-3" />}
                {copiedKey === rail.id ? 'Copied' : 'Copy'}
              </button>
            </div>
            {(rail.accountName || rail.routingOrSwift) && (
              <div className="text-[11px] text-slate-400 font-mono">
                {[rail.accountName, rail.routingOrSwift].filter(Boolean).join(' · ')}
              </div>
            )}
            {rail.instructions && (
              <div className="text-[11px] text-slate-400">{rail.instructions}</div>
            )}
          </div>
        ) : (
          <form onSubmit={handleSaveEditedRail} className="p-3.5 rounded-lg bg-[#06090F] border border-sky-500/30 space-y-3 text-xs">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              <div>
                <label className="block text-[11px] text-slate-400 mb-1">Display Name *</label>
                <input
                  type="text"
                  value={editForm.label}
                  onChange={(e) => setEditForm((f) => (f ? { ...f, label: e.target.value } : f))}
                  className="w-full px-2.5 py-2 rounded-lg bg-[#0B1019] border border-white/[0.12] text-slate-100"
                />
              </div>
              <div>
                <label className="block text-[11px] text-slate-400 mb-1">
                  Your Real Wallet Address / Pay ID / Bank Account *
                </label>
                <input
                  type="text"
                  value={editForm.destination}
                  onChange={(e) => setEditForm((f) => (f ? { ...f, destination: e.target.value } : f))}
                  placeholder="Paste your real treasury wallet or Pay ID..."
                  className="w-full px-2.5 py-2 rounded-lg bg-[#0B1019] border border-emerald-400/40 font-mono text-emerald-200"
                />
              </div>
              <div>
                <label className="block text-[11px] text-slate-400 mb-1">Asset / Method</label>
                <input
                  type="text"
                  value={editForm.assetOrMethod}
                  onChange={(e) => setEditForm((f) => (f ? { ...f, assetOrMethod: e.target.value } : f))}
                  className="w-full px-2.5 py-2 rounded-lg bg-[#0B1019] border border-white/[0.12] text-slate-100"
                />
              </div>
              <div>
                <label className="block text-[11px] text-slate-400 mb-1">Network / Rail</label>
                <input
                  type="text"
                  value={editForm.network}
                  onChange={(e) => setEditForm((f) => (f ? { ...f, network: e.target.value } : f))}
                  className="w-full px-2.5 py-2 rounded-lg bg-[#0B1019] border border-white/[0.12] text-slate-100"
                />
              </div>
              {editForm.category === 'manual' && (
                <>
                  <div>
                    <label className="block text-[11px] text-slate-400 mb-1">Account / Beneficiary Name</label>
                    <input
                      type="text"
                      value={editForm.accountName || ''}
                      onChange={(e) => setEditForm((f) => (f ? { ...f, accountName: e.target.value } : f))}
                      className="w-full px-2.5 py-2 rounded-lg bg-[#0B1019] border border-white/[0.12] text-slate-100"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] text-slate-400 mb-1">Routing / SWIFT / Bank Info</label>
                    <input
                      type="text"
                      value={editForm.routingOrSwift || ''}
                      onChange={(e) => setEditForm((f) => (f ? { ...f, routingOrSwift: e.target.value } : f))}
                      className="w-full px-2.5 py-2 rounded-lg bg-[#0B1019] border border-white/[0.12] text-slate-100"
                    />
                  </div>
                </>
              )}
              <div>
                <label className="block text-[11px] text-slate-400 mb-1">Buyer Input Label</label>
                <input
                  type="text"
                  value={editForm.referenceLabel}
                  onChange={(e) => setEditForm((f) => (f ? { ...f, referenceLabel: e.target.value } : f))}
                  className="w-full px-2.5 py-2 rounded-lg bg-[#0B1019] border border-white/[0.12] text-slate-100"
                />
              </div>
              <div>
                <label className="block text-[11px] text-slate-400 mb-1">Input Hint / Placeholder</label>
                <input
                  type="text"
                  value={editForm.referenceHint}
                  onChange={(e) => setEditForm((f) => (f ? { ...f, referenceHint: e.target.value } : f))}
                  className="w-full px-2.5 py-2 rounded-lg bg-[#0B1019] border border-white/[0.12] text-slate-100"
                />
              </div>
            </div>
            <div>
              <label className="block text-[11px] text-slate-400 mb-1">Instructions Shown to Buyer</label>
              <input
                type="text"
                value={editForm.instructions}
                onChange={(e) => setEditForm((f) => (f ? { ...f, instructions: e.target.value } : f))}
                className="w-full px-2.5 py-2 rounded-lg bg-[#0B1019] border border-white/[0.12] text-slate-100"
              />
            </div>
            {editForm.category === 'crypto' && (
              <label className="inline-flex items-center gap-2 text-[11px] text-slate-300 cursor-pointer">
                <input
                  type="checkbox"
                  checked={editForm.autoVerifySupported}
                  onChange={(e) =>
                    setEditForm((f) => (f ? { ...f, autoVerifySupported: e.target.checked } : f))
                  }
                  className="rounded border-white/20 bg-[#0B1019]"
                />
                <span>Supports On-Chain 0x Auto-Verify</span>
              </label>
            )}
            <div className="flex items-center justify-end gap-2 pt-1">
              <button
                type="button"
                onClick={() => {
                  setEditingRailId(null);
                  setEditForm(null);
                }}
                className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg border border-white/[0.12] text-slate-300 hover:bg-white/[0.05]"
              >
                <X className="w-3.5 h-3.5" />
                Cancel
              </button>
              <button
                type="submit"
                disabled={saving}
                className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg bg-gradient-to-r from-emerald-500 to-sky-600 text-white font-semibold hover:from-emerald-400 hover:to-sky-500 disabled:opacity-50"
              >
                <Save className="w-3.5 h-3.5" />
                Save Real Gateway ID
              </button>
            </div>
          </form>
        )}
      </div>
    );
  };

  return (
    <div className="space-y-6">
      {/* 1. Honest Ownership Warning + Live Summary */}
      <section
        className={`p-5 sm:p-6 rounded-xl border space-y-4 ${
          stats.sampleCount > 0
            ? 'bg-amber-500/[0.06] border-amber-500/35'
            : 'bg-emerald-500/[0.06] border-emerald-500/35'
        }`}
      >
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="flex items-start gap-3 max-w-3xl">
            {stats.sampleCount > 0 ? (
              <ShieldAlert className="w-5 h-5 text-amber-400 shrink-0 mt-0.5" />
            ) : (
              <ShieldCheck className="w-5 h-5 text-emerald-400 shrink-0 mt-0.5" />
            )}
            <div className="space-y-1">
              <h2 className="text-sm font-display font-bold text-slate-100">
                {stats.sampleCount > 0
                  ? 'Treasury Address Check: Demo Placeholder IDs Detected'
                  : 'Treasury Address Check: All Visible Gateways Use Real Configured IDs'}
              </h2>
              <p className="text-xs text-slate-300 leading-relaxed">
                {stats.sampleCount > 0
                  ? `No — the ${stats.sampleCount} highlighted Crypto/Transfer addresses (like 0x742d35Cc... or TNPeeaaFB7...) are built-in sample fallback IDs shipped with the template, NOT your personal wallet or Binance/Bybit IDs. Click "Edit ID" on any gateway below to replace them with your real wallet addresses, turn off any gateway or feature, or hide demo placeholders completely.`
                  : 'Every active payment rail below is using your Admin-saved or server-configured destination ID. You can toggle any gateway ON/OFF or add custom Crypto Wallets, Exchange Pay IDs, Bank Rails, and Payment Links at any time.'}
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={loadFullCatalog}
              disabled={catalogLoading}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-white/[0.12] bg-[#080C14] text-xs text-slate-200 hover:bg-white/[0.06] whitespace-nowrap"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${catalogLoading ? 'animate-spin text-sky-400' : ''}`} />
              Sync Catalog
            </button>
            <button
              type="button"
              onClick={onOpenAllFeatures}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-sky-400/35 bg-sky-500/15 text-xs font-semibold text-sky-200 hover:bg-sky-500/25 whitespace-nowrap"
            >
              <Globe className="w-3.5 h-3.5" />
              Turn ON / OFF Any App Feature
            </button>
            <button
              type="button"
              onClick={onOpenPackages}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-indigo-400/35 bg-indigo-500/15 text-xs font-semibold text-indigo-200 hover:bg-indigo-500/25 whitespace-nowrap"
            >
              <Layers className="w-3.5 h-3.5" />
              Manage Packages
            </button>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-x-5 gap-y-1.5 text-xs font-mono tabular-nums pt-2 border-t border-white/[0.08]">
          <span className="text-emerald-300">{stats.realCount} Real / Admin IDs</span>
          <span className="text-slate-600">·</span>
          <span className={stats.sampleCount > 0 ? 'text-amber-300' : 'text-slate-400'}>
            {stats.sampleCount} Demo Sample IDs
          </span>
          <span className="text-slate-600">·</span>
          <span className="text-sky-300">
            {stats.activeCrypto}/{cryptoRails.length} Crypto Gateways ON
          </span>
          <span className="text-slate-600">·</span>
          <span className="text-slate-300">
            {stats.activeManual}/{manualRails.length} Manual Gateways ON
          </span>
        </div>
      </section>

      {localError && (
        <div className="px-4 py-3 rounded-lg border border-rose-500/35 bg-rose-500/10 text-xs text-rose-200 flex items-center justify-between gap-2">
          <span>{localError}</span>
          <button type="button" onClick={() => setLocalError(null)} className="text-rose-300 hover:text-white">
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* 2. Master Gateway & Safety Switches (Turn ON / OFF Globally) */}
      <section className="p-5 sm:p-6 rounded-xl qb-panel space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-white/[0.07] pb-3">
          <div>
            <h3 className="text-sm font-semibold text-slate-100 flex items-center gap-2">
              <Zap className="w-4 h-4 text-sky-400" />
              Master Gateway Switches (Instant Turn ON / OFF)
            </h3>
            <p className="text-xs text-slate-400 mt-0.5">
              Immediately show or hide entire checkout categories across both Pre-Login Checkout and the Terminal Packages modal.
            </p>
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-3 text-xs">
          {(
            [
              {
                key: 'cryptoEnabled' as const,
                title: 'Crypto Gateway (Entire Tab)',
                desc: 'Enable or disable all crypto wallets & Exchange Pay IDs at checkout.',
                icon: Wallet,
                tone: 'emerald',
              },
              {
                key: 'automaticLinksEnabled' as const,
                title: 'Automatic Payment Links',
                desc: 'Enable or disable external instant checkout links with auto login delivery.',
                icon: Zap,
                tone: 'sky',
              },
              {
                key: 'manualEnabled' as const,
                title: 'Manual Bank, Wise & Local Rails',
                desc: 'Enable or disable Bank Wire, Wise, Zelle, custom manual wallets & proof uploads.',
                icon: Landmark,
                tone: 'amber',
              },
              {
                key: 'stripeEnabled' as const,
                title: 'Stripe Card / Apple Pay',
                desc: 'Allow Stripe hosted card checkout when STRIPE_SECRET_KEY is active.',
                icon: CreditCard,
                tone: 'indigo',
              },
              {
                key: 'hideSamplePlaceholders' as const,
                title: 'Hide Unedited Demo Sample IDs',
                desc: 'Prevent unedited template placeholder addresses from showing to buyers.',
                icon: EyeOff,
                tone: 'rose',
              },
            ] as const
          ).map((sw) => {
            const Icon = sw.icon;
            const checked = Boolean(currentGatewaysConfig.switches[sw.key]);
            return (
              <div
                key={sw.key}
                className="p-3.5 rounded-xl bg-[#080C14] border border-white/[0.08] flex items-center justify-between gap-3"
              >
                <div className="min-w-0 space-y-0.5">
                  <div className="font-semibold text-slate-100 flex items-center gap-1.5">
                    <Icon className="w-3.5 h-3.5 text-sky-400 shrink-0" />
                    <span className="truncate">{sw.title}</span>
                  </div>
                  <div className="text-[11px] text-slate-400 leading-snug">{sw.desc}</div>
                </div>
                <button
                  type="button"
                  role="switch"
                  aria-checked={checked}
                  disabled={saving}
                  onClick={() => handleToggleSwitch(sw.key)}
                  className={`relative inline-flex h-6 w-11 shrink-0 cursor-pointer items-center rounded-full border transition-colors ${
                    checked
                      ? sw.tone === 'amber'
                        ? 'bg-amber-500 border-amber-400'
                        : sw.tone === 'rose'
                        ? 'bg-rose-500 border-rose-400'
                        : 'bg-emerald-500 border-emerald-400'
                      : 'bg-white/[0.08] border-white/[0.15]'
                  }`}
                >
                  <span
                    className={`inline-block h-4 w-4 transform rounded-full bg-white transition-transform ${
                      checked ? 'translate-x-6' : 'translate-x-1'
                    }`}
                  />
                </button>
              </div>
            );
          })}
        </div>
      </section>

      {/* 3. Add Anything New Builder */}
      <section className="p-5 sm:p-6 rounded-xl qb-panel space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-white/[0.07] pb-3">
          <div>
            <h3 className="text-sm font-semibold text-slate-100 flex items-center gap-2">
              <Plus className="w-4 h-4 text-emerald-400" />
              Add Any Custom Payment Gateway, Exchange Pay ID, Bank Rail, or Link
            </h3>
            <p className="text-xs text-slate-400 mt-0.5">
              Start from a quick preset or define your own Crypto Wallet, Exchange UID, Regional Wallet, or Payment Link URL.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-1 p-1 rounded-lg bg-[#080C14] border border-white/[0.08]">
            {(
              [
                { id: 'crypto' as const, label: 'Crypto / Pay ID' },
                { id: 'manual' as const, label: 'Manual Bank / Wallet' },
                { id: 'auto_link' as const, label: 'Auto Payment Link' },
                { id: 'manual_link' as const, label: 'Manual Link' },
              ] as const
            ).map((m) => (
              <button
                key={m.id}
                type="button"
                onClick={() => {
                  setCreateMode(m.id);
                  setLocalError(null);
                }}
                className={`px-2.5 py-1 rounded-md text-[11px] font-semibold transition-colors whitespace-nowrap ${
                  createMode === m.id
                    ? 'bg-[#141E30] text-sky-300'
                    : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                {m.label}
              </button>
            ))}
          </div>
        </div>

        {(createMode === 'crypto' || createMode === 'manual') && (
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="text-[11px] text-slate-400 mr-1">Quick Templates:</span>
            {QUICK_PRESETS.filter((p) => p.category === createMode).map((preset) => (
              <button
                key={preset.title}
                type="button"
                onClick={() => applyPreset(preset)}
                className="px-2.5 py-1 rounded-md border border-white/[0.1] bg-[#080C14] text-[11px] font-medium text-sky-200 hover:border-sky-400/40 hover:bg-sky-500/10 transition-colors"
              >
                + {preset.title}
              </button>
            ))}
          </div>
        )}

        <form onSubmit={handleCreateNewGateway} className="space-y-3 text-xs">
          {createMode === 'crypto' || createMode === 'manual' ? (
            <>
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
                <div>
                  <label className="block text-[11px] text-slate-400 mb-1">Gateway Label *</label>
                  <input
                    type="text"
                    value={newRailForm.label}
                    onChange={(e) => setNewRailForm((f) => ({ ...f, label: e.target.value }))}
                    placeholder={
                      createMode === 'crypto'
                        ? 'e.g. Binance Pay UID or USDT BEP-20'
                        : 'e.g. Revolut EUR / PayPal Business'
                    }
                    className="w-full px-3 py-2 rounded-lg bg-[#080C14] border border-white/[0.12] text-slate-100"
                  />
                </div>
                <div>
                  <label className="block text-[11px] text-slate-400 mb-1">
                    {createMode === 'crypto'
                      ? 'Your Real Wallet Address / Pay ID *'
                      : 'Account Number / IBAN / Handle *'}
                  </label>
                  <input
                    type="text"
                    value={newRailForm.destination}
                    onChange={(e) => setNewRailForm((f) => ({ ...f, destination: e.target.value }))}
                    placeholder={
                      createMode === 'crypto'
                        ? '0x... / T... / Binance Pay ID'
                        : 'IBAN, handle, phone, or email'
                    }
                    className="w-full px-3 py-2 rounded-lg bg-[#080C14] border border-emerald-500/35 font-mono text-emerald-200"
                  />
                </div>
                <div>
                  <label className="block text-[11px] text-slate-400 mb-1">Asset / Currency</label>
                  <input
                    type="text"
                    value={newRailForm.assetOrMethod}
                    onChange={(e) => setNewRailForm((f) => ({ ...f, assetOrMethod: e.target.value }))}
                    className="w-full px-3 py-2 rounded-lg bg-[#080C14] border border-white/[0.12] text-slate-100"
                  />
                </div>
                <div>
                  <label className="block text-[11px] text-slate-400 mb-1">Network / Method</label>
                  <input
                    type="text"
                    value={newRailForm.network}
                    onChange={(e) => setNewRailForm((f) => ({ ...f, network: e.target.value }))}
                    className="w-full px-3 py-2 rounded-lg bg-[#080C14] border border-white/[0.12] text-slate-100"
                  />
                </div>
                {createMode === 'manual' && (
                  <>
                    <div>
                      <label className="block text-[11px] text-slate-400 mb-1">Beneficiary Name</label>
                      <input
                        type="text"
                        value={newRailForm.accountName}
                        onChange={(e) => setNewRailForm((f) => ({ ...f, accountName: e.target.value }))}
                        placeholder="Account holder name"
                        className="w-full px-3 py-2 rounded-lg bg-[#080C14] border border-white/[0.12] text-slate-100"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] text-slate-400 mb-1">Routing / SWIFT / Bank</label>
                      <input
                        type="text"
                        value={newRailForm.routingOrSwift}
                        onChange={(e) => setNewRailForm((f) => ({ ...f, routingOrSwift: e.target.value }))}
                        placeholder="Optional SWIFT / Bank name"
                        className="w-full px-3 py-2 rounded-lg bg-[#080C14] border border-white/[0.12] text-slate-100"
                      />
                    </div>
                  </>
                )}
                <div>
                  <label className="block text-[11px] text-slate-400 mb-1">Receipt Field Label</label>
                  <input
                    type="text"
                    value={newRailForm.referenceLabel}
                    onChange={(e) => setNewRailForm((f) => ({ ...f, referenceLabel: e.target.value }))}
                    className="w-full px-3 py-2 rounded-lg bg-[#080C14] border border-white/[0.12] text-slate-100"
                  />
                </div>
              </div>
              <div className="flex flex-col sm:flex-row gap-2.5">
                <input
                  type="text"
                  value={newRailForm.instructions}
                  onChange={(e) => setNewRailForm((f) => ({ ...f, instructions: e.target.value }))}
                  placeholder="Buyer instructions (e.g. Include your email in memo, or send exact amount via BEP-20)..."
                  className="flex-1 px-3 py-2 rounded-lg bg-[#080C14] border border-white/[0.12] text-slate-100"
                />
                <button
                  type="submit"
                  disabled={saving}
                  className="inline-flex items-center justify-center gap-1.5 px-4 py-2 rounded-lg bg-gradient-to-r from-emerald-500 to-sky-600 text-white font-semibold hover:from-emerald-400 hover:to-sky-500 disabled:opacity-50 whitespace-nowrap shrink-0"
                >
                  <Plus className="w-3.5 h-3.5" />
                  Add {createMode === 'crypto' ? 'Crypto Gateway' : 'Manual Gateway'}
                </button>
              </div>
            </>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5">
              <input
                type="text"
                value={newLinkForm.label}
                onChange={(e) => setNewLinkForm((f) => ({ ...f, label: e.target.value }))}
                placeholder={
                  createMode === 'auto_link'
                    ? 'Label (e.g. LemonSqueezy Pro Link)'
                    : 'Label (e.g. Wise Direct Pay Link)'
                }
                className="px-3 py-2 rounded-lg bg-[#080C14] border border-white/[0.12] text-slate-100"
              />
              <input
                type="text"
                value={newLinkForm.provider}
                onChange={(e) => setNewLinkForm((f) => ({ ...f, provider: e.target.value }))}
                placeholder="Provider (Stripe / Wise / PayPal)"
                className="px-3 py-2 rounded-lg bg-[#080C14] border border-white/[0.12] text-slate-100"
              />
              <input
                type="url"
                value={newLinkForm.url}
                onChange={(e) => setNewLinkForm((f) => ({ ...f, url: e.target.value }))}
                placeholder="https://..."
                className="px-3 py-2 rounded-lg bg-[#080C14] border border-white/[0.12] font-mono text-slate-100"
              />
              <button
                type="submit"
                disabled={saving}
                className="inline-flex items-center justify-center gap-1.5 px-4 py-2 rounded-lg bg-gradient-to-r from-sky-500 to-indigo-600 text-white font-semibold hover:from-sky-400 hover:to-indigo-500 disabled:opacity-50 whitespace-nowrap"
              >
                <Plus className="w-3.5 h-3.5" />
                Add {createMode === 'auto_link' ? 'Auto Link' : 'Manual Link'}
              </button>
            </div>
          )}
        </form>
      </section>

      {/* 4. Crypto Gateways List (Built-in + Custom) */}
      <section className="p-5 sm:p-6 rounded-xl qb-panel space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-white/[0.07] pb-3">
          <div>
            <h3 className="text-sm font-semibold text-slate-100 flex items-center gap-2">
              <Wallet className="w-4 h-4 text-emerald-400" />
              Crypto Wallets &amp; Exchange Pay Gateways ({cryptoRails.length})
            </h3>
            <p className="text-xs text-slate-400 mt-0.5">
              Edit any wallet address, switch individual coins ON/OFF, or replace built-in demo sample IDs with your real treasury addresses.
            </p>
          </div>
          <span className="text-xs font-mono text-emerald-300">
            Master Switch: {currentGatewaysConfig.switches.cryptoEnabled ? 'ON' : 'OFF'}
          </span>
        </div>

        <div className="grid grid-cols-1 xl:grid-cols-2 gap-4">
          {cryptoRails.map(renderRailCard)}
        </div>
      </section>

      {/* 5. Manual Transfer Gateways List */}
      <section className="p-5 sm:p-6 rounded-xl qb-panel space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-white/[0.07] pb-3">
          <div>
            <h3 className="text-sm font-semibold text-slate-100 flex items-center gap-2">
              <Landmark className="w-4 h-4 text-amber-400" />
              Bank Wire, Wise, Zelle &amp; Custom Manual Gateways ({manualRails.length})
            </h3>
            <p className="text-xs text-slate-400 mt-0.5">
              Configure real bank details, Wise handles, Zelle emails, or regional mobile money rails.
            </p>
          </div>
          <span className="text-xs font-mono text-amber-300">
            Master Switch: {currentGatewaysConfig.switches.manualEnabled ? 'ON' : 'OFF'}
          </span>
        </div>

        <div className="grid grid-cols-1 xl:grid-cols-2 gap-4">
          {manualRails.map(renderRailCard)}
        </div>
      </section>

      {/* 6. Configured Automatic & Manual Payment Links + Webhook */}
      <section className="p-5 sm:p-6 rounded-xl qb-panel space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-white/[0.07] pb-3">
          <div>
            <h3 className="text-sm font-semibold text-slate-100 flex items-center gap-2">
              <Link2 className="w-4 h-4 text-sky-400" />
              Payment Links &amp; Automatic Activation Webhook
            </h3>
            <p className="text-xs text-slate-400 mt-0.5">
              Turn individual payment URLs ON/OFF or connect Stripe/LemonSqueezy/Paddle webhooks for automatic pass emails.
            </p>
          </div>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
          {/* Automatic Links */}
          <div className="p-4 rounded-xl bg-[#080C14] border border-white/[0.08] space-y-3">
            <div className="flex items-center justify-between text-xs">
              <span className="font-semibold text-sky-300 flex items-center gap-1.5">
                <Zap className="w-3.5 h-3.5" />
                Automatic Payment Links ({(platformDraft.automaticPaymentLinks || []).length})
              </span>
              <span className="font-mono text-[11px] text-slate-400">
                {currentGatewaysConfig.switches.automaticLinksEnabled ? 'Category ON' : 'Category OFF'}
              </span>
            </div>

            {(platformDraft.automaticPaymentLinks || []).length === 0 ? (
              <div className="p-3 rounded-lg border border-dashed border-white/[0.1] text-[11px] text-slate-500">
                No automatic payment links added yet. Use the “Add Any Custom Payment Gateway” builder above.
              </div>
            ) : (
              <div className="space-y-2">
                {(platformDraft.automaticPaymentLinks || []).map((item) => (
                  <div
                    key={item.id}
                    className="p-3 rounded-lg bg-[#06090F] border border-white/[0.08] flex items-start justify-between gap-3 text-xs"
                  >
                    <div className="min-w-0 space-y-0.5">
                      <div className="font-semibold text-slate-100">
                        {item.label}{' '}
                        <span className="text-[10px] font-mono text-slate-400">· {item.provider}</span>
                      </div>
                      {isSafeHttpsLink(item.url) && (
                        <a
                          href={item.url}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1 text-[11px] font-mono text-sky-400 hover:underline break-all"
                        >
                          {item.url}
                          <ExternalLink className="w-3 h-3 shrink-0" />
                        </a>
                      )}
                    </div>
                    <div className="flex items-center gap-1.5 shrink-0">
                      <button
                        type="button"
                        disabled={saving}
                        onClick={() => handleToggleLink('automatic', item.id)}
                        className={`px-2 py-1 rounded text-[10px] font-mono font-semibold border ${
                          item.enabled
                            ? 'border-emerald-500/35 bg-emerald-500/15 text-emerald-300'
                            : 'border-white/[0.12] bg-white/[0.04] text-slate-400'
                        }`}
                      >
                        {item.enabled ? 'ON' : 'OFF'}
                      </button>
                      <button
                        type="button"
                        disabled={saving}
                        onClick={() => handleDeleteLink('automatic', item.id)}
                        className="p-1.5 rounded border border-rose-500/30 bg-rose-500/10 text-rose-300 hover:bg-rose-500/20"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}

            {webhookInfo && (
              <div className="p-3 rounded-lg bg-sky-500/[0.06] border border-sky-500/25 space-y-2 text-[11px]">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-semibold text-sky-200">Automatic Payment Webhook Callback</span>
                  <button
                    type="button"
                    onClick={onRotateWebhookSecret}
                    disabled={saving}
                    className="inline-flex items-center gap-1 text-amber-300 hover:text-amber-200 font-mono"
                  >
                    <RotateCcw className="w-3 h-3" />
                    Rotate Secret
                  </button>
                </div>
                <div className="flex items-center gap-2">
                  <code className="flex-1 px-2 py-1.5 rounded bg-[#06090F] border border-white/[0.08] font-mono text-slate-200 truncate">
                    {webhookInfo.webhookUrl}
                  </code>
                  <button
                    type="button"
                    onClick={() => handleCopy('wh_url', webhookInfo.webhookUrl)}
                    className="px-2 py-1 rounded border border-white/[0.12] text-slate-200 hover:bg-white/[0.06]"
                  >
                    {copiedKey === 'wh_url' ? 'Copied' : 'Copy URL'}
                  </button>
                </div>
                <div className="flex items-center gap-2">
                  <code className="flex-1 px-2 py-1.5 rounded bg-[#06090F] border border-white/[0.08] font-mono text-slate-200 truncate">
                    {showWebhookSecret ? webhookInfo.webhookSecret : '••••••••••••••••••••••••••••••••'}
                  </code>
                  <button
                    type="button"
                    onClick={onToggleShowWebhookSecret}
                    className="px-2 py-1 rounded border border-white/[0.12] text-slate-300"
                  >
                    {showWebhookSecret ? 'Hide' : 'Reveal'}
                  </button>
                  <button
                    type="button"
                    onClick={() => handleCopy('wh_sec', webhookInfo.webhookSecret)}
                    className="px-2 py-1 rounded border border-white/[0.12] text-slate-200 hover:bg-white/[0.06]"
                  >
                    {copiedKey === 'wh_sec' ? 'Copied' : 'Copy Secret'}
                  </button>
                </div>
              </div>
            )}
          </div>

          {/* Manual Links */}
          <div className="p-4 rounded-xl bg-[#080C14] border border-white/[0.08] space-y-3">
            <div className="flex items-center justify-between text-xs">
              <span className="font-semibold text-amber-300 flex items-center gap-1.5">
                <Mail className="w-3.5 h-3.5" />
                Manual Payment Links ({(platformDraft.manualPaymentLinks || []).length})
              </span>
              <span className="font-mono text-[11px] text-slate-400">
                {currentGatewaysConfig.switches.manualEnabled ? 'Category ON' : 'Category OFF'}
              </span>
            </div>

            {(platformDraft.manualPaymentLinks || []).length === 0 ? (
              <div className="p-3 rounded-lg border border-dashed border-white/[0.1] text-[11px] text-slate-500">
                No manual payment links added yet. Use “Add Any Custom Payment Gateway” above to add Wise/PayPal/Revolut payment links.
              </div>
            ) : (
              <div className="space-y-2">
                {(platformDraft.manualPaymentLinks || []).map((item) => (
                  <div
                    key={item.id}
                    className="p-3 rounded-lg bg-[#06090F] border border-white/[0.08] flex items-start justify-between gap-3 text-xs"
                  >
                    <div className="min-w-0 space-y-0.5">
                      <div className="font-semibold text-slate-100">
                        {item.label}{' '}
                        <span className="text-[10px] font-mono text-slate-400">· {item.provider}</span>
                      </div>
                      {isSafeHttpsLink(item.url) && (
                        <a
                          href={item.url}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1 text-[11px] font-mono text-amber-300 hover:underline break-all"
                        >
                          {item.url}
                          <ExternalLink className="w-3 h-3 shrink-0" />
                        </a>
                      )}
                    </div>
                    <div className="flex items-center gap-1.5 shrink-0">
                      <button
                        type="button"
                        disabled={saving}
                        onClick={() => handleToggleLink('manual', item.id)}
                        className={`px-2 py-1 rounded text-[10px] font-mono font-semibold border ${
                          item.enabled
                            ? 'border-emerald-500/35 bg-emerald-500/15 text-emerald-300'
                            : 'border-white/[0.12] bg-white/[0.04] text-slate-400'
                        }`}
                      >
                        {item.enabled ? 'ON' : 'OFF'}
                      </button>
                      <button
                        type="button"
                        disabled={saving}
                        onClick={() => handleDeleteLink('manual', item.id)}
                        className="p-1.5 rounded border border-rose-500/30 bg-rose-500/10 text-rose-300 hover:bg-rose-500/20"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      </section>
    </div>
  );
};
