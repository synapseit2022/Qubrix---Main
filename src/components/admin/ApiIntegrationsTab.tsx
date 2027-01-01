import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Activity,
  Check,
  KeyRound,
  Link2,
  Play,
  Plus,
  RefreshCw,
  Save,
  Search,
  Send,
  ShieldCheck,
  Trash2,
  X,
} from 'lucide-react';
import { useAuth } from '../../context/AuthContext.tsx';
import { siteFetch } from '../../context/SiteAccessContext.tsx';
import { formatTimestamp } from '../../utils/format.ts';
import {
  EXTERNAL_API_CATALOG_PRESETS,
  ExternalApiAuthType,
  ExternalApiCategory,
  ExternalApiCompanyPreset,
  ExternalApiEndpointSpec,
  ExternalApiExecuteResultDto,
  ExternalApiIntegrationDto,
  ExternalApiRequestLogDto,
} from '../../types/integrations.ts';

interface OverviewResponse {
  integrations: ExternalApiIntegrationDto[];
  logs: ExternalApiRequestLogDto[];
  catalogPresets: ExternalApiCompanyPreset[];
}

interface EditorFormState {
  id: number | null;
  companyName: string;
  displayName: string;
  category: ExternalApiCategory;
  description: string;
  baseUrl: string;
  authType: ExternalApiAuthType;
  authHeaderName: string;
  authQueryParam: string;
  apiKeyInput: string;
  apiSecretInput: string;
  clearApiKey: boolean;
  clearApiSecret: boolean;
  defaultHeadersText: string;
  secretHeaderKey: string;
  secretHeaderVal: string;
  endpoints: ExternalApiEndpointSpec[];
  testPath: string;
  testMethod: 'GET' | 'POST';
  timeoutMs: number;
  rateLimitPerMin: number;
  environment: 'production' | 'sandbox';
  enabled: boolean;
}

const CATEGORY_LABELS: Record<ExternalApiCategory, string> = {
  market_data: 'Market Data',
  payments: 'Payments & Billing',
  messaging: 'Messaging & Alerts',
  analytics: 'On-Chain & Analytics',
  crm: 'CRM & Growth',
  webhooks: 'Webhooks',
  exchange: 'Exchanges & Brokers',
  custom: 'Custom Partner',
};

const AUTH_TYPE_LABELS: Record<ExternalApiAuthType, string> = {
  none: 'No Auth (Public)',
  api_key_header: 'API Key in Header',
  api_key_query: 'API Key in Query Param',
  bearer_token: 'Bearer Token',
  basic_auth: 'Basic Auth (Key + Secret)',
  hmac_webhook: 'HMAC SHA-256 Signed Webhook',
};

function makeBlankForm(preset?: ExternalApiCompanyPreset): EditorFormState {
  const p = preset || EXTERNAL_API_CATALOG_PRESETS[EXTERNAL_API_CATALOG_PRESETS.length - 1];
  return {
    id: null,
    companyName: preset ? p.companyName : '',
    displayName: preset ? p.displayName : '',
    category: p.category,
    description: preset ? p.description : '',
    baseUrl: preset ? p.baseUrl : 'https://',
    authType: p.authType,
    authHeaderName: p.authHeaderName || 'X-API-Key',
    authQueryParam: p.authQueryParam || 'api_key',
    apiKeyInput: '',
    apiSecretInput: '',
    clearApiKey: false,
    clearApiSecret: false,
    defaultHeadersText: JSON.stringify(p.defaultHeaders || { Accept: 'application/json' }, null, 2),
    secretHeaderKey: '',
    secretHeaderVal: '',
    endpoints: (p.endpoints || []).map((ep) => ({ ...ep })),
    testPath: p.testPath || '/',
    testMethod: p.testMethod || 'GET',
    timeoutMs: 10000,
    rateLimitPerMin: p.rateLimitPerMin || 60,
    environment: 'production',
    enabled: true,
  };
}

function integrationToForm(item: ExternalApiIntegrationDto): EditorFormState {
  return {
    id: item.id,
    companyName: item.companyName,
    displayName: item.displayName,
    category: item.category,
    description: item.description,
    baseUrl: item.baseUrl,
    authType: item.authType,
    authHeaderName: item.authHeaderName,
    authQueryParam: item.authQueryParam,
    apiKeyInput: '',
    apiSecretInput: '',
    clearApiKey: false,
    clearApiSecret: false,
    defaultHeadersText: JSON.stringify(item.defaultHeaders || {}, null, 2),
    secretHeaderKey: '',
    secretHeaderVal: '',
    endpoints: (item.endpoints || []).map((ep) => ({ ...ep })),
    testPath: item.testPath || '/',
    testMethod: item.testMethod,
    timeoutMs: item.timeoutMs,
    rateLimitPerMin: item.rateLimitPerMin,
    environment: item.environment,
    enabled: item.enabled,
  };
}

function prettyFormatJson(raw: string): string {
  try {
    return JSON.stringify(JSON.parse(raw), null, 2);
  } catch {
    return raw;
  }
}

export const ApiIntegrationsTab: React.FC = () => {
  const { getToken } = useAuth();

  const [integrations, setIntegrations] = useState<ExternalApiIntegrationDto[]>([]);
  const [logs, setLogs] = useState<ExternalApiRequestLogDto[]>([]);
  const [presets, setPresets] = useState<ExternalApiCompanyPreset[]>(EXTERNAL_API_CATALOG_PRESETS);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [testingId, setTestingId] = useState<number | null>(null);
  const [executing, setExecuting] = useState(false);
  const [feedback, setFeedback] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  const [searchQuery, setSearchQuery] = useState('');
  const [categoryFilter, setCategoryFilter] = useState<'all' | ExternalApiCategory>('all');
  const [catalogOpen, setCatalogOpen] = useState(false);

  const [selectedId, setSelectedId] = useState<number | null>(null);
  const [form, setForm] = useState<EditorFormState>(() => makeBlankForm());
  const [confirmDeleteId, setConfirmDeleteId] = useState<number | null>(null);

  // Runner console state
  const [runnerMethod, setRunnerMethod] = useState<'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE'>('GET');
  const [runnerPath, setRunnerPath] = useState('/');
  const [runnerBody, setRunnerBody] = useState('');
  const [runnerResult, setRunnerResult] = useState<ExternalApiExecuteResultDto | null>(null);

  const loadOverview = useCallback(async () => {
    setLoading(true);
    try {
      const token = await getToken();
      if (!token) throw new Error('Admin session expired.');
      const res = await siteFetch('/api/admin/integrations', {
        headers: { Authorization: `Bearer ${token}` },
      });
      const json = (await res.json()) as OverviewResponse & { error?: string };
      if (!res.ok) throw new Error(json.error || 'Failed to load external API integrations.');

      const list = Array.isArray(json.integrations) ? json.integrations : [];
      setIntegrations(list);
      setLogs(Array.isArray(json.logs) ? json.logs : []);
      if (Array.isArray(json.catalogPresets) && json.catalogPresets.length > 0) {
        setPresets(json.catalogPresets);
      }

      setSelectedId((prev) => {
        if (prev && list.some((i) => i.id === prev)) return prev;
        return list[0]?.id ?? null;
      });
    } catch (err) {
      setFeedback({
        type: 'err',
        text: err instanceof Error ? err.message : 'Unable to load external API connections.',
      });
    } finally {
      setLoading(false);
    }
  }, [getToken]);

  useEffect(() => {
    void loadOverview();
  }, [loadOverview]);

  const selectedIntegration = useMemo(
    () => integrations.find((i) => i.id === selectedId) || null,
    [integrations, selectedId]
  );

  useEffect(() => {
    if (selectedIntegration) {
      setForm(integrationToForm(selectedIntegration));
      setRunnerMethod(selectedIntegration.testMethod);
      setRunnerPath(selectedIntegration.testPath || '/');
      setRunnerBody('');
    }
  }, [selectedIntegration]);

  const filteredIntegrations = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return integrations.filter((item) => {
      if (categoryFilter !== 'all' && item.category !== categoryFilter) return false;
      if (!q) return true;
      return (
        item.companyName.toLowerCase().includes(q) ||
        item.displayName.toLowerCase().includes(q) ||
        item.baseUrl.toLowerCase().includes(q) ||
        item.category.toLowerCase().includes(q)
      );
    });
  }, [integrations, searchQuery, categoryFilter]);

  const stats = useMemo(() => {
    const total = integrations.length;
    const enabled = integrations.filter((i) => i.enabled).length;
    const healthy = integrations.filter((i) => i.lastTestStatus === 'ok').length;
    return { total, enabled, healthy, logsCount: logs.length };
  }, [integrations, logs]);

  const handleSelectPreset = (preset: ExternalApiCompanyPreset) => {
    setSelectedId(null);
    setForm(makeBlankForm(preset));
    setRunnerMethod(preset.testMethod || 'GET');
    setRunnerPath(preset.testPath || '/');
    setRunnerBody('');
    setRunnerResult(null);
    setCatalogOpen(false);
    setFeedback({
      type: 'ok',
      text: `Loaded ${preset.companyName} template. Enter your credentials and click Save Connection.`,
    });
  };

  const handleStartCustom = () => {
    setSelectedId(null);
    setForm(makeBlankForm());
    setRunnerMethod('GET');
    setRunnerPath('/health');
    setRunnerBody('');
    setRunnerResult(null);
    setCatalogOpen(false);
  };

  const handleSaveIntegration = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setFeedback(null);
    try {
      let parsedDefaultHeaders: Record<string, string> = {};
      if (form.defaultHeadersText.trim()) {
        try {
          const parsed = JSON.parse(form.defaultHeadersText);
          if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
            throw new Error('Default headers must be a JSON object.');
          }
          parsedDefaultHeaders = parsed;
        } catch (err) {
          throw new Error(err instanceof Error ? err.message : 'Invalid JSON in Default Headers.');
        }
      }

      const secretHeaders: Record<string, string> | undefined =
        form.secretHeaderKey.trim() && form.secretHeaderVal.trim()
          ? { [form.secretHeaderKey.trim()]: form.secretHeaderVal.trim() }
          : undefined;

      const payload = {
        companyName: form.companyName.trim(),
        displayName: form.displayName.trim() || `${form.companyName.trim()} API`,
        category: form.category,
        description: form.description.trim(),
        baseUrl: form.baseUrl.trim(),
        authType: form.authType,
        authHeaderName: form.authHeaderName.trim(),
        authQueryParam: form.authQueryParam.trim(),
        ...(form.apiKeyInput.trim() ? { apiKey: form.apiKeyInput.trim() } : {}),
        ...(form.clearApiKey ? { clearApiKey: true } : {}),
        ...(form.apiSecretInput.trim() ? { apiSecret: form.apiSecretInput.trim() } : {}),
        ...(form.clearApiSecret ? { clearApiSecret: true } : {}),
        ...(secretHeaders ? { secretHeaders } : {}),
        defaultHeaders: parsedDefaultHeaders,
        endpoints: form.endpoints,
        testPath: form.testPath.trim() || '/',
        testMethod: form.testMethod,
        timeoutMs: Number(form.timeoutMs) || 10000,
        rateLimitPerMin: Number(form.rateLimitPerMin) || 60,
        environment: form.environment,
        enabled: form.enabled,
      };

      const token = await getToken();
      if (!token) throw new Error('Authentication expired.');

      const isEdit = Boolean(form.id);
      const url = isEdit ? `/api/admin/integrations/${form.id}` : '/api/admin/integrations';
      const res = await siteFetch(url, {
        method: isEdit ? 'PATCH' : 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify(payload),
      });
      const json = (await res.json()) as { integration?: ExternalApiIntegrationDto; error?: string };
      if (!res.ok || !json.integration) {
        throw new Error(json.error || `Save failed (${res.status})`);
      }

      await loadOverview();
      setSelectedId(json.integration.id);
      setForm(integrationToForm(json.integration));
      setFeedback({
        type: 'ok',
        text: `${isEdit ? 'Updated' : 'Connected'} ${json.integration.companyName} (${json.integration.displayName}) with AES-256-GCM encrypted credentials.`,
      });
    } catch (err) {
      setFeedback({
        type: 'err',
        text: err instanceof Error ? err.message : 'Unable to save integration.',
      });
    } finally {
      setSaving(false);
    }
  };

  const handleToggleEnabled = async (item: ExternalApiIntegrationDto) => {
    setSaving(true);
    setFeedback(null);
    try {
      const token = await getToken();
      if (!token) throw new Error('Authentication expired.');
      const res = await siteFetch(`/api/admin/integrations/${item.id}`, {
        method: 'PATCH',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ enabled: !item.enabled }),
      });
      const json = (await res.json()) as { error?: string };
      if (!res.ok) throw new Error(json.error || 'Toggle failed.');
      await loadOverview();
      setFeedback({
        type: 'ok',
        text: `${item.companyName} API ${!item.enabled ? 'enabled' : 'paused'}.`,
      });
    } catch (err) {
      setFeedback({
        type: 'err',
        text: err instanceof Error ? err.message : 'Toggle failed.',
      });
    } finally {
      setSaving(false);
    }
  };

  const handleDeleteIntegration = async (id: number) => {
    setSaving(true);
    setFeedback(null);
    try {
      const token = await getToken();
      if (!token) throw new Error('Authentication expired.');
      const res = await siteFetch(`/api/admin/integrations/${id}`, {
        method: 'DELETE',
        headers: { Authorization: `Bearer ${token}` },
      });
      const json = (await res.json()) as { error?: string };
      if (!res.ok) throw new Error(json.error || 'Delete failed.');
      setConfirmDeleteId(null);
      setRunnerResult(null);
      if (selectedId === id) {
        setSelectedId(null);
        setForm(makeBlankForm());
      }
      await loadOverview();
      setFeedback({ type: 'ok', text: 'External API integration removed.' });
    } catch (err) {
      setFeedback({
        type: 'err',
        text: err instanceof Error ? err.message : 'Delete failed.',
      });
    } finally {
      setSaving(false);
    }
  };

  const handleTestConnection = async (id: number) => {
    setTestingId(id);
    setFeedback(null);
    try {
      const token = await getToken();
      if (!token) throw new Error('Authentication expired.');
      const res = await siteFetch(`/api/admin/integrations/${id}/test`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}` },
      });
      const json = (await res.json()) as {
        integration?: ExternalApiIntegrationDto;
        result?: ExternalApiExecuteResultDto;
        error?: string;
      };
      if (!res.ok && !json.result) throw new Error(json.error || 'Test failed.');
      if (json.result) setRunnerResult(json.result);
      await loadOverview();
      setFeedback({
        type: json.result?.ok ? 'ok' : 'err',
        text: json.result?.ok
          ? `Verified ${json.integration?.companyName || 'API'} (${json.result.httpStatus} OK in ${json.result.latencyMs}ms).`
          : `Health test failed: ${json.result?.error || json.error || 'Unknown error'}`,
      });
    } catch (err) {
      setFeedback({
        type: 'err',
        text: err instanceof Error ? err.message : 'Health check failed.',
      });
    } finally {
      setTestingId(null);
    }
  };

  const handleExecuteRunner = async () => {
    if (!form.id) {
      setFeedback({ type: 'err', text: 'Save the integration first before running live requests.' });
      return;
    }
    setExecuting(true);
    setFeedback(null);
    try {
      const token = await getToken();
      if (!token) throw new Error('Authentication expired.');
      const res = await siteFetch(`/api/admin/integrations/${form.id}/execute`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          method: runnerMethod,
          path: runnerPath,
          bodyText: runnerBody,
        }),
      });
      const json = (await res.json()) as {
        result?: ExternalApiExecuteResultDto;
        error?: string;
      };
      if (!res.ok && !json.result) throw new Error(json.error || 'Execution failed.');
      if (json.result) setRunnerResult(json.result);
      await loadOverview();
    } catch (err) {
      setFeedback({
        type: 'err',
        text: err instanceof Error ? err.message : 'Request failed.',
      });
    } finally {
      setExecuting(false);
    }
  };

  const handleAddEndpoint = () => {
    setForm((prev) => ({
      ...prev,
      endpoints: [
        ...prev.endpoints,
        {
          id: `ep_${Date.now().toString(36)}`,
          name: 'New Endpoint',
          method: 'GET',
          path: '/v1/resource',
          description: '',
          samplePayload: '',
        },
      ],
    }));
  };

  const handleClearSecretHeaders = async () => {
    if (!form.id) return;
    setSaving(true);
    try {
      const token = await getToken();
      if (!token) throw new Error('Authentication expired.');
      const res = await siteFetch(`/api/admin/integrations/${form.id}`, {
        method: 'PATCH',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ clearSecretHeaders: true }),
      });
      if (!res.ok) throw new Error('Failed to clear secret headers.');
      await loadOverview();
      setFeedback({ type: 'ok', text: 'Cleared encrypted secret headers.' });
    } catch (err) {
      setFeedback({ type: 'err', text: err instanceof Error ? err.message : 'Clear failed.' });
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* Top Action Bar & KPI Strip */}
      <section className="rounded-xl qb-panel p-5 space-y-5">
        <div className="flex flex-wrap items-start justify-between gap-4 border-b border-white/[0.07] pb-4">
          <div className="space-y-1">
            <div className="text-xs text-slate-400 flex items-center gap-2">
              <Link2 className="w-3.5 h-3.5 text-sky-400" />
              <span>External Partner &amp; Data Connections</span>
              <span aria-hidden="true">·</span>
              <span>AES-256-GCM Encrypted Vault</span>
            </div>
            <h2 className="text-xl font-display font-bold text-slate-100">
              External Company API Integration Hub
            </h2>
            <p className="text-xs text-slate-400 max-w-2xl">
              Connect external providers across market data, billing, CRM, messaging, and custom partner APIs. Credentials stay encrypted on the server and outbound requests enforce public HTTPS host verification.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => setCatalogOpen((prev) => !prev)}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-white/[0.1] bg-white/[0.03] hover:bg-white/[0.08] text-xs font-medium text-slate-200 transition-colors whitespace-nowrap shrink-0"
            >
              <Plus className="w-3.5 h-3.5 text-sky-400" />
              <span>{catalogOpen ? 'Hide Company Catalog' : 'Company Templates'}</span>
            </button>
            <button
              type="button"
              onClick={handleStartCustom}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-sky-500 hover:bg-sky-400 text-slate-950 text-xs font-semibold transition-colors whitespace-nowrap shrink-0"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>New Custom API</span>
            </button>
          </div>
        </div>

        <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
          <div className="p-3.5 rounded-lg bg-[#080C14] border border-white/[0.06]">
            <div className="text-xs text-slate-400">Connected Companies</div>
            <div className="text-2xl font-mono font-bold tabular-nums text-slate-100 mt-1">
              {stats.total}
            </div>
          </div>
          <div className="p-3.5 rounded-lg bg-[#080C14] border border-white/[0.06]">
            <div className="text-xs text-slate-400">Active Integrations</div>
            <div className="text-2xl font-mono font-bold tabular-nums text-sky-300 mt-1">
              {stats.enabled}
            </div>
          </div>
          <div className="p-3.5 rounded-lg bg-[#080C14] border border-white/[0.06]">
            <div className="text-xs text-slate-400">Verified Healthy</div>
            <div className="text-2xl font-mono font-bold tabular-nums text-emerald-400 mt-1">
              {stats.healthy}
            </div>
          </div>
          <div className="p-3.5 rounded-lg bg-[#080C14] border border-white/[0.06]">
            <div className="text-xs text-slate-400">Logged Test Calls</div>
            <div className="text-2xl font-mono font-bold tabular-nums text-slate-200 mt-1">
              {stats.logsCount}
            </div>
          </div>
        </div>
      </section>

      {feedback && (
        <div
          className={`px-4 py-3 rounded-xl border text-xs flex items-center justify-between gap-3 ${
            feedback.type === 'ok'
              ? 'border-emerald-500/30 bg-emerald-500/10 text-emerald-300'
              : 'border-rose-500/30 bg-rose-500/10 text-rose-300'
          }`}
        >
          <span>{feedback.text}</span>
          <button
            type="button"
            onClick={() => setFeedback(null)}
            className="text-slate-400 hover:text-slate-200"
            aria-label="Dismiss message"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* Quick-Connect Company Catalog */}
      {catalogOpen && (
        <section className="rounded-xl qb-panel p-5 space-y-4">
          <div className="flex items-center justify-between gap-4">
            <div>
              <h3 className="text-sm font-display font-semibold text-slate-100">
                Quick-Connect External Company Presets
              </h3>
              <p className="text-xs text-slate-400">
                Select a provider blueprint to pre-fill Base URL, authentication strategy, and starter endpoints.
              </p>
            </div>
            <button
              type="button"
              onClick={() => setCatalogOpen(false)}
              className="text-xs text-slate-400 hover:text-slate-200"
            >
              Close
            </button>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 gap-3">
            {presets.map((preset) => (
              <button
                key={preset.id}
                type="button"
                onClick={() => handleSelectPreset(preset)}
                className="text-left p-4 rounded-lg bg-[#080C14] border border-white/[0.07] hover:border-sky-500/40 transition-colors space-y-2"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="font-semibold text-sm text-slate-100">{preset.companyName}</span>
                  <span className="text-[11px] font-mono text-sky-300">{CATEGORY_LABELS[preset.category]}</span>
                </div>
                <div className="text-xs text-slate-400 line-clamp-2">{preset.description}</div>
                <div className="text-[11px] font-mono text-slate-500 truncate">{preset.baseUrl}</div>
              </button>
            ))}
          </div>
        </section>
      )}

      {/* Split Workspace: Connections Directory (Left) + Editor & Live Runner (Right) */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
        {/* Directory Column */}
        <section className="xl:col-span-4 rounded-xl qb-panel p-4 space-y-4">
          <div className="space-y-3">
            <div className="relative">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search company or endpoint URL..."
                className="w-full pl-9 pr-3 py-2 rounded-lg bg-[#080C14] border border-white/[0.08] text-xs text-slate-100 placeholder:text-slate-500"
              />
            </div>

            <div className="flex flex-wrap gap-1 p-1 rounded-lg bg-[#080C14] border border-white/[0.06]">
              {(
                [
                  { id: 'all', label: 'All' },
                  { id: 'market_data', label: 'Market' },
                  { id: 'payments', label: 'Billing' },
                  { id: 'messaging', label: 'Messaging' },
                  { id: 'crm', label: 'CRM' },
                  { id: 'custom', label: 'Custom' },
                ] as const
              ).map((cat) => (
                <button
                  key={cat.id}
                  type="button"
                  onClick={() => setCategoryFilter(cat.id)}
                  className={`px-2.5 py-1 rounded-md text-[11px] font-medium transition-colors whitespace-nowrap ${
                    categoryFilter === cat.id
                      ? 'bg-[#141E30] text-sky-300'
                      : 'text-slate-400 hover:text-slate-200'
                  }`}
                >
                  {cat.label}
                </button>
              ))}
            </div>
          </div>

          {loading ? (
            <div className="space-y-2.5">
              {[1, 2, 3].map((n) => (
                <div key={n} className="h-20 rounded-lg bg-[#080C14] border border-white/[0.06] animate-pulse" />
              ))}
            </div>
          ) : filteredIntegrations.length === 0 ? (
            <div className="p-6 rounded-lg bg-[#080C14] border border-white/[0.06] text-center space-y-3">
              <p className="text-xs text-slate-400">
                {integrations.length === 0
                  ? 'No external company APIs connected yet. Pick a company template or add a custom partner endpoint.'
                  : 'No API connections match your filter.'}
              </p>
              <button
                type="button"
                onClick={() => setCatalogOpen(true)}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-sky-500/15 border border-sky-500/30 text-sky-300 text-xs font-medium hover:bg-sky-500/25"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>Browse Company Templates</span>
              </button>
            </div>
          ) : (
            <div className="space-y-2">
              {filteredIntegrations.map((item) => {
                const isSelected = selectedId === item.id;
                const statusLabel =
                  item.lastTestStatus === 'ok'
                    ? `Healthy · ${item.lastTestHttpStatus || 200} · ${item.lastTestLatencyMs ?? 0}ms`
                    : item.lastTestStatus === 'error'
                    ? `Error · ${item.lastTestHttpStatus || 'Net'}`
                    : 'Untested';
                return (
                  <div
                    key={item.id}
                    onClick={() => {
                      setSelectedId(item.id);
                      setRunnerResult(null);
                    }}
                    role="button"
                    tabIndex={0}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' || e.key === ' ') {
                        e.preventDefault();
                        setSelectedId(item.id);
                        setRunnerResult(null);
                      }
                    }}
                    className={`p-3.5 rounded-lg border transition-colors cursor-pointer space-y-2 ${
                      isSelected
                        ? 'bg-[#0F1729] border-sky-500/50'
                        : 'bg-[#080C14] border-white/[0.07] hover:border-white/[0.15]'
                    }`}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <div className="text-sm font-semibold text-slate-100 truncate">
                          {item.companyName}
                        </div>
                        <div className="text-xs text-slate-400 truncate">{item.displayName}</div>
                      </div>
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          void handleToggleEnabled(item);
                        }}
                        className={`px-2 py-1 rounded text-[11px] font-mono whitespace-nowrap shrink-0 border ${
                          item.enabled
                            ? 'border-emerald-500/30 bg-emerald-500/10 text-emerald-300'
                            : 'border-slate-600/40 bg-slate-800/60 text-slate-400'
                        }`}
                      >
                        {item.enabled ? 'Enabled' : 'Paused'}
                      </button>
                    </div>

                    <div className="flex flex-wrap items-center gap-1.5 text-[11px] font-mono text-slate-400">
                      <span>{CATEGORY_LABELS[item.category]}</span>
                      <span aria-hidden="true">·</span>
                      <span>{item.environment}</span>
                      <span aria-hidden="true">·</span>
                      <span
                        className={
                          item.lastTestStatus === 'ok'
                            ? 'text-emerald-400'
                            : item.lastTestStatus === 'error'
                            ? 'text-rose-400'
                            : 'text-slate-500'
                        }
                      >
                        {statusLabel}
                      </span>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </section>

        {/* Configuration & Live Tester Column */}
        <div className="xl:col-span-8 space-y-6">
          <form onSubmit={handleSaveIntegration} className="rounded-xl qb-panel p-5 space-y-5">
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-white/[0.07] pb-4">
              <div>
                <div className="text-xs text-slate-400 flex items-center gap-2">
                  <span>{form.id ? `Editing Integration #${form.id}` : 'New External API Connection'}</span>
                  {selectedIntegration?.hasApiKey && (
                    <>
                      <span aria-hidden="true">·</span>
                      <span className="font-mono text-emerald-400">
                        Key Stored ({selectedIntegration.apiKeyMasked})
                      </span>
                    </>
                  )}
                </div>
                <h3 className="text-base font-display font-bold text-slate-100 mt-0.5">
                  {form.companyName || 'Configure Company Connection'}
                </h3>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                {form.id && (
                  <>
                    <button
                      type="button"
                      disabled={testingId === form.id}
                      onClick={() => void handleTestConnection(form.id!)}
                      className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-emerald-500/30 bg-emerald-500/10 hover:bg-emerald-500/20 text-emerald-300 text-xs font-medium whitespace-nowrap shrink-0"
                    >
                      {testingId === form.id ? (
                        <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                      ) : (
                        <Activity className="w-3.5 h-3.5" />
                      )}
                      <span>Test Connection</span>
                    </button>

                    {confirmDeleteId === form.id ? (
                      <div className="inline-flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() => void handleDeleteIntegration(form.id!)}
                          className="px-3 py-2 rounded-lg bg-rose-600 hover:bg-rose-500 text-white text-xs font-semibold whitespace-nowrap"
                        >
                          Confirm Delete
                        </button>
                        <button
                          type="button"
                          onClick={() => setConfirmDeleteId(null)}
                          className="px-2.5 py-2 rounded-lg border border-white/[0.1] text-xs text-slate-300"
                        >
                          Cancel
                        </button>
                      </div>
                    ) : (
                      <button
                        type="button"
                        onClick={() => setConfirmDeleteId(form.id)}
                        className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-rose-500/30 text-rose-300 hover:bg-rose-500/10 text-xs font-medium whitespace-nowrap"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                        <span>Remove</span>
                      </button>
                    )}
                  </>
                )}

                <button
                  type="submit"
                  disabled={saving}
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-sky-500 hover:bg-sky-400 text-slate-950 text-xs font-semibold transition-colors whitespace-nowrap shrink-0"
                >
                  <Save className="w-3.5 h-3.5" />
                  <span>{saving ? 'Saving...' : form.id ? 'Save Changes' : 'Save Connection'}</span>
                </button>
              </div>
            </div>

            {/* Company Metadata */}
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <label className="space-y-1.5 block">
                <span className="text-xs font-medium text-slate-300">Company Name</span>
                <input
                  type="text"
                  required
                  value={form.companyName}
                  onChange={(e) => setForm((p) => ({ ...p, companyName: e.target.value }))}
                  placeholder="e.g. CoinGecko, Stripe, Slack, Polygon.io"
                  className="w-full px-3 py-2 rounded-lg bg-[#080C14] border border-white/[0.09] text-xs text-slate-100"
                />
              </label>

              <label className="space-y-1.5 block">
                <span className="text-xs font-medium text-slate-300">Connection Display Name</span>
                <input
                  type="text"
                  value={form.displayName}
                  onChange={(e) => setForm((p) => ({ ...p, displayName: e.target.value }))}
                  placeholder="e.g. Production Market Feed"
                  className="w-full px-3 py-2 rounded-lg bg-[#080C14] border border-white/[0.09] text-xs text-slate-100"
                />
              </label>

              <label className="space-y-1.5 block">
                <span className="text-xs font-medium text-slate-300">Category</span>
                <select
                  value={form.category}
                  onChange={(e) =>
                    setForm((p) => ({ ...p, category: e.target.value as ExternalApiCategory }))
                  }
                  className="w-full px-3 py-2 rounded-lg bg-[#080C14] border border-white/[0.09] text-xs text-slate-100"
                >
                  {Object.entries(CATEGORY_LABELS).map(([k, label]) => (
                    <option key={k} value={k}>
                      {label}
                    </option>
                  ))}
                </select>
              </label>

              <label className="space-y-1.5 block">
                <span className="text-xs font-medium text-slate-300">Environment</span>
                <select
                  value={form.environment}
                  onChange={(e) =>
                    setForm((p) => ({ ...p, environment: e.target.value as 'production' | 'sandbox' }))
                  }
                  className="w-full px-3 py-2 rounded-lg bg-[#080C14] border border-white/[0.09] text-xs text-slate-100"
                >
                  <option value="production">Production</option>
                  <option value="sandbox">Sandbox / Staging</option>
                </select>
              </label>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-12 gap-4">
              <label className="md:col-span-6 space-y-1.5 block">
                <span className="text-xs font-medium text-slate-300">Base HTTPS URL</span>
                <input
                  type="url"
                  required
                  value={form.baseUrl}
                  onChange={(e) => setForm((p) => ({ ...p, baseUrl: e.target.value }))}
                  placeholder="https://api.company.com/v1"
                  className="w-full px-3 py-2 rounded-lg bg-[#080C14] border border-white/[0.09] text-xs font-mono text-slate-100"
                />
              </label>

              <label className="md:col-span-3 space-y-1.5 block">
                <span className="text-xs font-medium text-slate-300">Timeout (ms)</span>
                <input
                  type="number"
                  min={1000}
                  max={30000}
                  value={form.timeoutMs}
                  onChange={(e) => setForm((p) => ({ ...p, timeoutMs: Number(e.target.value) }))}
                  className="w-full px-3 py-2 rounded-lg bg-[#080C14] border border-white/[0.09] text-xs font-mono tabular-nums text-slate-100"
                />
              </label>

              <label className="md:col-span-3 space-y-1.5 block">
                <span className="text-xs font-medium text-slate-300">Rate Cap (/min)</span>
                <input
                  type="number"
                  min={1}
                  max={10000}
                  value={form.rateLimitPerMin}
                  onChange={(e) =>
                    setForm((p) => ({ ...p, rateLimitPerMin: Number(e.target.value) }))
                  }
                  className="w-full px-3 py-2 rounded-lg bg-[#080C14] border border-white/[0.09] text-xs font-mono tabular-nums text-slate-100"
                />
              </label>
            </div>

            <label className="space-y-1.5 block">
              <span className="text-xs font-medium text-slate-300">Notes / Purpose</span>
              <input
                type="text"
                value={form.description}
                onChange={(e) => setForm((p) => ({ ...p, description: e.target.value }))}
                placeholder="Describe what data or actions this external company API powers."
                className="w-full px-3 py-2 rounded-lg bg-[#080C14] border border-white/[0.09] text-xs text-slate-100"
              />
            </label>

            {/* Authentication & Encrypted Secrets */}
            <div className="pt-4 border-t border-white/[0.07] space-y-4">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2 text-xs font-semibold text-slate-200">
                  <KeyRound className="w-4 h-4 text-sky-400" />
                  <span>Authentication &amp; Encrypted Credentials</span>
                </div>
                <label className="inline-flex items-center gap-2 text-xs text-slate-300 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={form.enabled}
                    onChange={(e) => setForm((p) => ({ ...p, enabled: e.target.checked }))}
                    className="rounded border-slate-600"
                  />
                  <span>Integration Active</span>
                </label>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                <label className="space-y-1.5 block">
                  <span className="text-xs font-medium text-slate-300">Auth Method</span>
                  <select
                    value={form.authType}
                    onChange={(e) =>
                      setForm((p) => ({ ...p, authType: e.target.value as ExternalApiAuthType }))
                    }
                    className="w-full px-3 py-2 rounded-lg bg-[#080C14] border border-white/[0.09] text-xs text-slate-100"
                  >
                    {Object.entries(AUTH_TYPE_LABELS).map(([k, label]) => (
                      <option key={k} value={k}>
                        {label}
                      </option>
                    ))}
                  </select>
                </label>

                {(form.authType === 'api_key_header' ||
                  form.authType === 'bearer_token' ||
                  form.authType === 'hmac_webhook') && (
                  <label className="space-y-1.5 block">
                    <span className="text-xs font-medium text-slate-300">Header Name</span>
                    <input
                      type="text"
                      value={form.authHeaderName}
                      onChange={(e) => setForm((p) => ({ ...p, authHeaderName: e.target.value }))}
                      placeholder={
                        form.authType === 'bearer_token'
                          ? 'Authorization'
                          : form.authType === 'hmac_webhook'
                          ? 'X-Signature-256'
                          : 'X-API-Key'
                      }
                      className="w-full px-3 py-2 rounded-lg bg-[#080C14] border border-white/[0.09] text-xs font-mono text-slate-100"
                    />
                  </label>
                )}

                {form.authType === 'api_key_query' && (
                  <label className="space-y-1.5 block">
                    <span className="text-xs font-medium text-slate-300">Query Parameter Name</span>
                    <input
                      type="text"
                      value={form.authQueryParam}
                      onChange={(e) => setForm((p) => ({ ...p, authQueryParam: e.target.value }))}
                      placeholder="apikey"
                      className="w-full px-3 py-2 rounded-lg bg-[#080C14] border border-white/[0.09] text-xs font-mono text-slate-100"
                    />
                  </label>
                )}

                <label className="space-y-1.5 block">
                  <span className="text-xs font-medium text-slate-300">Health Check Endpoint</span>
                  <div className="flex gap-1.5">
                    <select
                      value={form.testMethod}
                      onChange={(e) =>
                        setForm((p) => ({ ...p, testMethod: e.target.value as 'GET' | 'POST' }))
                      }
                      className="px-2 py-2 rounded-lg bg-[#080C14] border border-white/[0.09] text-xs font-mono text-slate-100"
                    >
                      <option value="GET">GET</option>
                      <option value="POST">POST</option>
                    </select>
                    <input
                      type="text"
                      value={form.testPath}
                      onChange={(e) => setForm((p) => ({ ...p, testPath: e.target.value }))}
                      placeholder="/ping"
                      className="flex-1 px-3 py-2 rounded-lg bg-[#080C14] border border-white/[0.09] text-xs font-mono text-slate-100"
                    />
                  </div>
                </label>
              </div>

              {form.authType !== 'none' && (
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between text-xs">
                      <span className="font-medium text-slate-300">
                        {form.authType === 'basic_auth'
                          ? 'API Username / Client ID'
                          : 'API Key / Bearer Token'}
                      </span>
                      {selectedIntegration?.hasApiKey && !form.clearApiKey && (
                        <button
                          type="button"
                          onClick={() => setForm((p) => ({ ...p, clearApiKey: true, apiKeyInput: '' }))}
                          className="text-[11px] text-rose-400 hover:underline"
                        >
                          Clear Stored ({selectedIntegration.apiKeyMasked})
                        </button>
                      )}
                    </div>
                    <input
                      type="password"
                      value={form.apiKeyInput}
                      onChange={(e) =>
                        setForm((p) => ({ ...p, apiKeyInput: e.target.value, clearApiKey: false }))
                      }
                      placeholder={
                        selectedIntegration?.hasApiKey && !form.clearApiKey
                          ? `Stored ${selectedIntegration.apiKeyMasked} — enter new value to rotate`
                          : 'Paste API key or token (encrypted on save)'
                      }
                      className="w-full px-3 py-2 rounded-lg bg-[#080C14] border border-white/[0.09] text-xs font-mono text-slate-100"
                    />
                  </div>

                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between text-xs">
                      <span className="font-medium text-slate-300">
                        {form.authType === 'hmac_webhook'
                          ? 'HMAC Signing Secret'
                          : 'API Secret / Secondary Password (Optional)'}
                      </span>
                      {selectedIntegration?.hasApiSecret && !form.clearApiSecret && (
                        <button
                          type="button"
                          onClick={() =>
                            setForm((p) => ({ ...p, clearApiSecret: true, apiSecretInput: '' }))
                          }
                          className="text-[11px] text-rose-400 hover:underline"
                        >
                          Clear Stored ({selectedIntegration.apiSecretMasked})
                        </button>
                      )}
                    </div>
                    <input
                      type="password"
                      value={form.apiSecretInput}
                      onChange={(e) =>
                        setForm((p) => ({
                          ...p,
                          apiSecretInput: e.target.value,
                          clearApiSecret: false,
                        }))
                      }
                      placeholder={
                        selectedIntegration?.hasApiSecret && !form.clearApiSecret
                          ? `Stored ${selectedIntegration.apiSecretMasked} — enter new value to rotate`
                          : 'Optional secret or signing key'
                      }
                      className="w-full px-3 py-2 rounded-lg bg-[#080C14] border border-white/[0.09] text-xs font-mono text-slate-100"
                    />
                  </div>
                </div>
              )}

              {/* Public & Secret Custom Headers */}
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <label className="space-y-1.5 block">
                  <span className="text-xs font-medium text-slate-300">
                    Standard Headers (JSON)
                  </span>
                  <textarea
                    rows={3}
                    value={form.defaultHeadersText}
                    onChange={(e) => setForm((p) => ({ ...p, defaultHeadersText: e.target.value }))}
                    className="w-full px-3 py-2 rounded-lg bg-[#080C14] border border-white/[0.09] text-xs font-mono text-slate-100"
                  />
                </label>

                <div className="space-y-2">
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-medium text-slate-300">
                      Add Encrypted Secret Header (Optional)
                    </span>
                    {selectedIntegration && selectedIntegration.secretHeaderKeys.length > 0 && (
                      <button
                        type="button"
                        onClick={() => void handleClearSecretHeaders()}
                        className="text-[11px] text-rose-400 hover:underline"
                      >
                        Clear ({selectedIntegration.secretHeaderKeys.join(', ')})
                      </button>
                    )}
                  </div>
                  <div className="grid grid-cols-2 gap-2">
                    <input
                      type="text"
                      value={form.secretHeaderKey}
                      onChange={(e) => setForm((p) => ({ ...p, secretHeaderKey: e.target.value }))}
                      placeholder="Header name (e.g. X-Org-Secret)"
                      className="px-3 py-2 rounded-lg bg-[#080C14] border border-white/[0.09] text-xs font-mono text-slate-100"
                    />
                    <input
                      type="password"
                      value={form.secretHeaderVal}
                      onChange={(e) => setForm((p) => ({ ...p, secretHeaderVal: e.target.value }))}
                      placeholder="Secret header value"
                      className="px-3 py-2 rounded-lg bg-[#080C14] border border-white/[0.09] text-xs font-mono text-slate-100"
                    />
                  </div>
                  <p className="text-[11px] text-slate-500">
                    Stored encrypted at rest via AES-256-GCM and injected automatically on server outbound calls.
                  </p>
                </div>
              </div>
            </div>

            {/* Configured Partner Endpoints */}
            <div className="pt-4 border-t border-white/[0.07] space-y-3">
              <div className="flex items-center justify-between gap-2">
                <div>
                  <h4 className="text-xs font-semibold text-slate-200">
                    Configured Company Endpoints ({form.endpoints.length})
                  </h4>
                  <p className="text-[11px] text-slate-500">
                    Save reusable REST actions and click Load in Console to execute them immediately.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={handleAddEndpoint}
                  className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-white/[0.1] bg-white/[0.03] hover:bg-white/[0.07] text-xs text-slate-200"
                >
                  <Plus className="w-3.5 h-3.5 text-sky-400" />
                  <span>Add Endpoint</span>
                </button>
              </div>

              {form.endpoints.length > 0 && (
                <div className="space-y-2">
                  {form.endpoints.map((ep, idx) => (
                    <div
                      key={ep.id}
                      className="grid grid-cols-1 md:grid-cols-12 gap-2 items-center p-2.5 rounded-lg bg-[#080C14] border border-white/[0.06]"
                    >
                      <input
                        type="text"
                        value={ep.name}
                        onChange={(e) =>
                          setForm((p) => ({
                            ...p,
                            endpoints: p.endpoints.map((x, i) =>
                              i === idx ? { ...x, name: e.target.value } : x
                            ),
                          }))
                        }
                        placeholder="Action name"
                        className="md:col-span-3 px-2.5 py-1.5 rounded bg-[#0C121D] border border-white/[0.08] text-xs text-slate-100"
                      />
                      <select
                        value={ep.method}
                        onChange={(e) =>
                          setForm((p) => ({
                            ...p,
                            endpoints: p.endpoints.map((x, i) =>
                              i === idx
                                ? { ...x, method: e.target.value as ExternalApiEndpointSpec['method'] }
                                : x
                            ),
                          }))
                        }
                        className="md:col-span-2 px-2 py-1.5 rounded bg-[#0C121D] border border-white/[0.08] text-xs font-mono text-slate-100"
                      >
                        <option value="GET">GET</option>
                        <option value="POST">POST</option>
                        <option value="PUT">PUT</option>
                        <option value="PATCH">PATCH</option>
                        <option value="DELETE">DELETE</option>
                      </select>
                      <input
                        type="text"
                        value={ep.path}
                        onChange={(e) =>
                          setForm((p) => ({
                            ...p,
                            endpoints: p.endpoints.map((x, i) =>
                              i === idx ? { ...x, path: e.target.value } : x
                            ),
                          }))
                        }
                        placeholder="/v1/path"
                        className="md:col-span-4 px-2.5 py-1.5 rounded bg-[#0C121D] border border-white/[0.08] text-xs font-mono text-slate-100"
                      />
                      <div className="md:col-span-3 flex items-center justify-end gap-1.5">
                        <button
                          type="button"
                          onClick={() => {
                            setRunnerMethod(ep.method);
                            setRunnerPath(ep.path);
                            setRunnerBody(ep.samplePayload || '');
                          }}
                          className="px-2.5 py-1.5 rounded border border-sky-500/30 bg-sky-500/10 text-sky-300 text-[11px] font-medium hover:bg-sky-500/20 whitespace-nowrap"
                        >
                          Use in Runner
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            setForm((p) => ({
                              ...p,
                              endpoints: p.endpoints.filter((_, i) => i !== idx),
                            }))
                          }
                          className="p-1.5 rounded text-slate-400 hover:text-rose-400"
                          aria-label="Remove endpoint"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </form>

          {/* Live Server-Side API Request Console */}
          {form.id && (
            <section className="rounded-xl qb-panel p-5 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-3 border-b border-white/[0.07] pb-3">
                <div className="space-y-0.5">
                  <div className="text-xs text-slate-400 flex items-center gap-1.5">
                    <ShieldCheck className="w-3.5 h-3.5 text-emerald-400" />
                    <span>Server-Side Authenticated Request Runner</span>
                  </div>
                  <h4 className="text-sm font-display font-semibold text-slate-100">
                    Test &amp; Inspect Live Endpoint Response
                  </h4>
                </div>
                {runnerResult && (
                  <div className="text-xs font-mono tabular-nums flex items-center gap-2">
                    <span className={runnerResult.ok ? 'text-emerald-400' : 'text-rose-400'}>
                      {runnerResult.ok ? 'HTTP OK' : 'FAILED'} ({runnerResult.httpStatus ?? 'ERR'})
                    </span>
                    <span aria-hidden="true">·</span>
                    <span className="text-slate-400">{runnerResult.latencyMs}ms</span>
                  </div>
                )}
              </div>

              <div className="flex flex-wrap gap-2">
                <select
                  value={runnerMethod}
                  onChange={(e) =>
                    setRunnerMethod(e.target.value as 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE')
                  }
                  className="px-3 py-2 rounded-lg bg-[#080C14] border border-white/[0.09] text-xs font-mono text-slate-100"
                >
                  <option value="GET">GET</option>
                  <option value="POST">POST</option>
                  <option value="PUT">PUT</option>
                  <option value="PATCH">PATCH</option>
                  <option value="DELETE">DELETE</option>
                </select>
                <input
                  type="text"
                  value={runnerPath}
                  onChange={(e) => setRunnerPath(e.target.value)}
                  placeholder="/v1/endpoint"
                  className="flex-1 min-w-[220px] px-3 py-2 rounded-lg bg-[#080C14] border border-white/[0.09] text-xs font-mono text-slate-100"
                />
                <button
                  type="button"
                  disabled={executing}
                  onClick={() => void handleExecuteRunner()}
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-emerald-500 hover:bg-emerald-400 text-slate-950 text-xs font-semibold transition-colors whitespace-nowrap shrink-0"
                >
                  {executing ? (
                    <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                  ) : (
                    <Send className="w-3.5 h-3.5" />
                  )}
                  <span>{executing ? 'Sending...' : 'Send Request'}</span>
                </button>
              </div>

              {runnerMethod !== 'GET' && runnerMethod !== 'DELETE' && (
                <label className="block space-y-1">
                  <span className="text-xs text-slate-400">JSON Request Body</span>
                  <textarea
                    rows={3}
                    value={runnerBody}
                    onChange={(e) => setRunnerBody(e.target.value)}
                    placeholder='{"event":"test"}'
                    className="w-full px-3 py-2 rounded-lg bg-[#080C14] border border-white/[0.09] text-xs font-mono text-slate-100"
                  />
                </label>
              )}

              {runnerResult && (
                <div className="space-y-2">
                  <div className="text-[11px] font-mono text-slate-400 truncate">
                    Target: {runnerResult.targetUrl}
                    {runnerResult.error ? ` · ${runnerResult.error}` : ''}
                  </div>
                  <pre className="max-h-64 overflow-auto p-3.5 rounded-lg bg-[#06090F] border border-white/[0.08] text-xs font-mono text-slate-200 whitespace-pre-wrap break-all">
                    {prettyFormatJson(runnerResult.responseBody || '(empty response body)')}
                  </pre>
                </div>
              )}
            </section>
          )}
        </div>
      </div>

      {/* Outbound Request Audit Table */}
      <section className="rounded-xl qb-panel p-5 space-y-4">
        <div className="flex items-center justify-between gap-3">
          <div>
            <h3 className="text-sm font-display font-semibold text-slate-100">
              Recent External API Call Log
            </h3>
            <p className="text-xs text-slate-400">
              Audit trail of connection health checks and admin test requests with redacted credentials.
            </p>
          </div>
          <button
            type="button"
            onClick={() => void loadOverview()}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-white/[0.09] text-xs text-slate-300 hover:bg-white/[0.05]"
          >
            <RefreshCw className="w-3.5 h-3.5" />
            <span>Refresh</span>
          </button>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead>
              <tr className="border-b border-white/[0.08] text-slate-400 font-medium">
                <th className="py-2 px-3">Timestamp</th>
                <th className="py-2 px-3">Company</th>
                <th className="py-2 px-3">Method &amp; Path</th>
                <th className="py-2 px-3">Result</th>
                <th className="py-2 px-3 text-right">Latency</th>
                <th className="py-2 px-3">Triggered By</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-white/[0.05] font-mono tabular-nums">
              {logs.length === 0 ? (
                <tr>
                  <td colSpan={6} className="py-6 text-center font-sans text-slate-500">
                    No outbound API requests logged yet. Run a connection test above to verify a partner API.
                  </td>
                </tr>
              ) : (
                logs.slice(0, 20).map((log) => (
                  <tr key={log.id} className="hover:bg-white/[0.02]">
                    <td className="py-2 px-3 text-slate-400 whitespace-nowrap">
                      {formatTimestamp(log.createdAt)}
                    </td>
                    <td className="py-2 px-3 font-sans font-medium text-slate-200 whitespace-nowrap">
                      {log.companyName}
                    </td>
                    <td className="py-2 px-3 text-slate-300 max-w-[260px] truncate" title={log.targetPath}>
                      {log.method} {log.targetPath}
                    </td>
                    <td className="py-2 px-3 whitespace-nowrap">
                      <span
                        className={`inline-flex items-center gap-1 ${
                          log.success ? 'text-emerald-400' : 'text-rose-400'
                        }`}
                      >
                        {log.success ? <Check className="w-3 h-3" /> : <Play className="w-3 h-3" />}
                        <span>
                          {log.success ? `OK (${log.httpStatus ?? 200})` : `ERR (${log.httpStatus ?? 'NET'})`}
                        </span>
                      </span>
                    </td>
                    <td className="py-2 px-3 text-right text-slate-300 whitespace-nowrap">
                      {log.latencyMs}ms
                    </td>
                    <td className="py-2 px-3 font-sans text-slate-400 whitespace-nowrap">
                      {log.triggeredByEmail}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
};
