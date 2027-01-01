import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import type {
  AgencyPartnershipMode,
  AgencyPortalWorkspacePayload,
  AgencyWhiteLabelConfigDto,
} from '../types/agency.ts';

// Strictly in-memory token store (never localStorage or sessionStorage)
let inMemoryAgencyToken: string | null = null;

export interface LicenseKeyPreviewDto {
  valid: boolean;
  keyCode?: string;
  packageSlug?: 'pro' | 'vip';
  durationDays?: number;
  agencyName?: string;
  reason?: string;
}

export interface AgencyRegistrationInput {
  agencyName: string;
  contactName: string;
  email: string;
  password: string;
  websiteUrl?: string;
  marketingChannels?: string;
  partnershipMode: AgencyPartnershipMode;
  requestedCommissionPct: number;
  requestedRetainerUsd?: number;
  requestedLicensePriceUsd?: number;
  requestedTermsNote: string;
  payoutMethod: 'usdc' | 'bank' | 'wise';
  payoutAddress?: string;
  whiteLabelBrandName?: string;
}

interface AgencyAuthContextValue {
  token: string | null;
  workspace: AgencyPortalWorkspacePayload | null;
  loading: boolean;
  error: string | null;
  whiteLabelPartner: AgencyWhiteLabelConfigDto | null;
  partnerRef: string | null;
  campaignSlug: string | null;
  pendingLicenseKey: string;
  licensePreview: LicenseKeyPreviewDto | null;
  licensePreviewLoading: boolean;
  initialAgencyPortalRequested: boolean;
  setPendingLicenseKey: (raw: string) => void;
  clearPendingLicenseKey: () => void;
  clearError: () => void;
  registerAgency: (
    input: AgencyRegistrationInput
  ) => Promise<{ ok: boolean; error?: string }>;
  loginAgency: (email: string, password: string) => Promise<{ ok: boolean; error?: string }>;
  logoutAgency: () => void;
  refreshWorkspace: () => Promise<void>;
  updateProfile: (patch: {
    contactName?: string;
    websiteUrl?: string;
    marketingChannels?: string;
    payoutMethod?: 'usdc' | 'bank' | 'wise';
    payoutAddress?: string;
  }) => Promise<{ ok: boolean; error?: string }>;
  updateWhiteLabel: (patch: {
    enabled?: boolean;
    slug?: string;
    brandName?: string;
    tagline?: string;
    logoUrl?: string;
    accentColor?: string;
    supportEmail?: string;
    ctaLabel?: string;
    hideParentBranding?: boolean;
  }) => Promise<{ ok: boolean; error?: string }>;
  mintLicenseKeys: (input: {
    packageSlug: 'pro' | 'vip';
    durationDays?: number;
    maxUses?: number;
    quantity?: number;
    resalePriceUsd?: number;
    customerNote?: string;
  }) => Promise<{ ok: boolean; error?: string; count?: number }>;
  revokeLicenseKey: (keyId: number) => Promise<{ ok: boolean; error?: string }>;
  createCampaign: (input: {
    label: string;
    channel?: string;
    utmCampaign?: string;
  }) => Promise<{ ok: boolean; error?: string }>;
  requestPayout: (input: {
    amountUsd: number;
    payoutMethod?: 'usdc' | 'bank' | 'wise';
    payoutAddress?: string;
    note?: string;
  }) => Promise<{ ok: boolean; error?: string }>;
}

const AgencyAuthContext = createContext<AgencyAuthContextValue | null>(null);

const PARTNER_REF_STORAGE_KEY = 'qubrix_pending_partner_ref_v1';
const CAMPAIGN_SLUG_STORAGE_KEY = 'qubrix_pending_campaign_slug_v1';
const LICENSE_KEY_STORAGE_KEY = 'qubrix_pending_license_key_v1';
const CLICK_TRACKED_KEY = 'qubrix_partner_click_tracked_v1';

function extractInitialPartnerParams(): {
  partnerRef: string | null;
  campaignSlug: string | null;
  licenseKey: string;
  agencyRequested: boolean;
} {
  if (typeof window === 'undefined') {
    return { partnerRef: null, campaignSlug: null, licenseKey: '', agencyRequested: false };
  }
  try {
    const params = new URLSearchParams(window.location.search);
    const partnerParam = (params.get('partner') || params.get('ref') || '').trim();
    const campaignParam = (params.get('campaign') || '').trim();
    const licenseParam = (params.get('license') || '').trim().toUpperCase();
    const agencyParam = params.get('agency') === '1' || window.location.hash === '#agency';

    let changed = false;
    if (partnerParam) {
      sessionStorage.setItem(PARTNER_REF_STORAGE_KEY, partnerParam);
      if (params.has('partner')) {
        params.delete('partner');
        changed = true;
      }
      if (params.has('ref')) {
        params.delete('ref');
        changed = true;
      }
    }
    if (campaignParam) {
      sessionStorage.setItem(CAMPAIGN_SLUG_STORAGE_KEY, campaignParam);
      params.delete('campaign');
      changed = true;
    }
    if (licenseParam) {
      sessionStorage.setItem(LICENSE_KEY_STORAGE_KEY, licenseParam);
      params.delete('license');
      changed = true;
    }
    if (changed) {
      const nextSearch = params.toString();
      const nextUrl = `${window.location.pathname}${nextSearch ? `?${nextSearch}` : ''}${window.location.hash}`;
      window.history.replaceState({}, '', nextUrl);
    }

    return {
      partnerRef: partnerParam || sessionStorage.getItem(PARTNER_REF_STORAGE_KEY) || null,
      campaignSlug: campaignParam || sessionStorage.getItem(CAMPAIGN_SLUG_STORAGE_KEY) || null,
      licenseKey: licenseParam || sessionStorage.getItem(LICENSE_KEY_STORAGE_KEY) || '',
      agencyRequested: agencyParam,
    };
  } catch {
    return { partnerRef: null, campaignSlug: null, licenseKey: '', agencyRequested: false };
  }
}

export const AgencyAuthProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [initial] = useState(() => extractInitialPartnerParams());
  const [token, setToken] = useState<string | null>(() => inMemoryAgencyToken);
  const [workspace, setWorkspace] = useState<AgencyPortalWorkspacePayload | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [whiteLabelPartner, setWhiteLabelPartner] = useState<AgencyWhiteLabelConfigDto | null>(null);
  const [partnerRef] = useState<string | null>(initial.partnerRef);
  const [campaignSlug] = useState<string | null>(initial.campaignSlug);
  const [pendingLicenseKey, setPendingLicenseKeyState] = useState<string>(initial.licenseKey);
  const [licensePreview, setLicensePreview] = useState<LicenseKeyPreviewDto | null>(null);
  const [licensePreviewLoading, setLicensePreviewLoading] = useState(false);

  const setPendingLicenseKey = useCallback((raw: string) => {
    const cleaned = raw.toUpperCase();
    setPendingLicenseKeyState(cleaned);
    try {
      if (cleaned.trim()) {
        sessionStorage.setItem(LICENSE_KEY_STORAGE_KEY, cleaned.trim());
      } else {
        sessionStorage.removeItem(LICENSE_KEY_STORAGE_KEY);
      }
    } catch {
      // ignore storage errors
    }
  }, []);

  const clearPendingLicenseKey = useCallback(() => {
    setPendingLicenseKeyState('');
    setLicensePreview(null);
    try {
      sessionStorage.removeItem(LICENSE_KEY_STORAGE_KEY);
    } catch {
      // ignore storage errors
    }
  }, []);

  const clearError = useCallback(() => setError(null), []);

  // Load public white-label branding if ?partner=SLUG or ?ref=CODE was visited
  useEffect(() => {
    if (!partnerRef) return;
    let cancelled = false;
    fetch(`/api/agency/public/partner/${encodeURIComponent(partnerRef)}`)
      .then((res) => res.json())
      .then((json: { partner?: AgencyWhiteLabelConfigDto | null }) => {
        if (!cancelled && json.partner) {
          setWhiteLabelPartner(json.partner);
        }
      })
      .catch(() => {});

    try {
      const trackKey = `${partnerRef}:${campaignSlug || ''}`;
      if (sessionStorage.getItem(CLICK_TRACKED_KEY) !== trackKey) {
        sessionStorage.setItem(CLICK_TRACKED_KEY, trackKey);
        fetch('/api/agency/public/track-click', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            partnerSlugOrRef: partnerRef,
            campaignSlug: campaignSlug || undefined,
          }),
        }).catch(() => {});
      }
    } catch {
      // ignore tracking errors
    }

    return () => {
      cancelled = true;
    };
  }, [partnerRef, campaignSlug]);

  // Debounced public preview for ?license=KEY or typed license key on login/signup
  useEffect(() => {
    const trimmed = pendingLicenseKey.trim();
    if (trimmed.length < 6) {
      setLicensePreview(null);
      setLicensePreviewLoading(false);
      return;
    }
    let cancelled = false;
    setLicensePreviewLoading(true);
    const timer = setTimeout(() => {
      fetch(`/api/license-keys/preview/${encodeURIComponent(trimmed)}`)
        .then((res) => res.json())
        .then((json: LicenseKeyPreviewDto) => {
          if (!cancelled) setLicensePreview(json);
        })
        .catch(() => {
          if (!cancelled) setLicensePreview(null);
        })
        .finally(() => {
          if (!cancelled) setLicensePreviewLoading(false);
        });
    }, 260);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [pendingLicenseKey]);

  const applyAuthSession = useCallback((nextToken: string, nextWorkspace: AgencyPortalWorkspacePayload) => {
    inMemoryAgencyToken = nextToken;
    setToken(nextToken);
    setWorkspace(nextWorkspace);
    setError(null);
  }, []);

  const logoutAgency = useCallback(() => {
    inMemoryAgencyToken = null;
    setToken(null);
    setWorkspace(null);
    setError(null);
  }, []);

  const agencyRequest = useCallback(
    async <T,>(
      url: string,
      opts: { method?: string; body?: unknown } = {}
    ): Promise<{ ok: boolean; data?: T; error?: string }> => {
      const activeToken = inMemoryAgencyToken || token;
      if (!activeToken) {
        return { ok: false, error: 'Agency session expired. Please sign in again.' };
      }
      try {
        const res = await fetch(url, {
          method: opts.method || 'GET',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${activeToken}`,
          },
          body: opts.body !== undefined ? JSON.stringify(opts.body) : undefined,
        });
        const json = (await res.json().catch(() => ({}))) as T & {
          error?: string;
          code?: string;
        };
        if (res.status === 401) {
          logoutAgency();
          return { ok: false, error: json.error || 'Agency session expired. Please sign in again.' };
        }
        if (!res.ok) {
          return { ok: false, error: json.error || `Request failed (${res.status})` };
        }
        return { ok: true, data: json };
      } catch (err) {
        return {
          ok: false,
          error: err instanceof Error ? err.message : 'Network error connecting to agency portal.',
        };
      }
    },
    [token, logoutAgency]
  );

  const registerAgency = useCallback(
    async (input: AgencyRegistrationInput): Promise<{ ok: boolean; error?: string }> => {
      setLoading(true);
      setError(null);
      try {
        const res = await fetch('/api/agency/register', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(input),
        });
        const json = (await res.json().catch(() => ({}))) as {
          ok?: boolean;
          token?: string;
          workspace?: AgencyPortalWorkspacePayload;
          error?: string;
        };
        if (!res.ok || !json.token || !json.workspace) {
          const msg = json.error || `Registration failed (${res.status})`;
          setError(msg);
          return { ok: false, error: msg };
        }
        applyAuthSession(json.token, json.workspace);
        return { ok: true };
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'Network error registering agency.';
        setError(msg);
        return { ok: false, error: msg };
      } finally {
        setLoading(false);
      }
    },
    [applyAuthSession]
  );

  const loginAgency = useCallback(
    async (email: string, password: string): Promise<{ ok: boolean; error?: string }> => {
      setLoading(true);
      setError(null);
      try {
        const res = await fetch('/api/agency/login', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ email, password }),
        });
        const json = (await res.json().catch(() => ({}))) as {
          ok?: boolean;
          token?: string;
          workspace?: AgencyPortalWorkspacePayload;
          error?: string;
        };
        if (!res.ok || !json.token || !json.workspace) {
          const msg = json.error || `Sign in failed (${res.status})`;
          setError(msg);
          return { ok: false, error: msg };
        }
        applyAuthSession(json.token, json.workspace);
        return { ok: true };
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'Network error signing into agency portal.';
        setError(msg);
        return { ok: false, error: msg };
      } finally {
        setLoading(false);
      }
    },
    [applyAuthSession]
  );

  const refreshWorkspace = useCallback(async () => {
    const res = await agencyRequest<{ ok: boolean; workspace: AgencyPortalWorkspacePayload }>(
      '/api/agency/me'
    );
    if (res.ok && res.data?.workspace) {
      setWorkspace(res.data.workspace);
    }
  }, [agencyRequest]);

  const updateProfile = useCallback(
    async (patch: {
      contactName?: string;
      websiteUrl?: string;
      marketingChannels?: string;
      payoutMethod?: 'usdc' | 'bank' | 'wise';
      payoutAddress?: string;
    }) => {
      const res = await agencyRequest<{ workspace?: AgencyPortalWorkspacePayload }>(
        '/api/agency/profile',
        { method: 'PUT', body: patch }
      );
      if (res.ok && res.data?.workspace) setWorkspace(res.data.workspace);
      return { ok: res.ok, error: res.error };
    },
    [agencyRequest]
  );

  const updateWhiteLabel = useCallback(
    async (patch: {
      enabled?: boolean;
      slug?: string;
      brandName?: string;
      tagline?: string;
      logoUrl?: string;
      accentColor?: string;
      supportEmail?: string;
      ctaLabel?: string;
      hideParentBranding?: boolean;
    }) => {
      const res = await agencyRequest<{ workspace?: AgencyPortalWorkspacePayload }>(
        '/api/agency/white-label',
        { method: 'PUT', body: patch }
      );
      if (res.ok && res.data?.workspace) setWorkspace(res.data.workspace);
      return { ok: res.ok, error: res.error };
    },
    [agencyRequest]
  );

  const mintLicenseKeys = useCallback(
    async (input: {
      packageSlug: 'pro' | 'vip';
      durationDays?: number;
      maxUses?: number;
      quantity?: number;
      resalePriceUsd?: number;
      customerNote?: string;
    }) => {
      const res = await agencyRequest<{
        keys?: unknown[];
        workspace?: AgencyPortalWorkspacePayload;
      }>('/api/agency/license-keys', { method: 'POST', body: input });
      if (res.ok && res.data?.workspace) setWorkspace(res.data.workspace);
      return {
        ok: res.ok,
        error: res.error,
        count: res.data?.keys?.length ?? 0,
      };
    },
    [agencyRequest]
  );

  const revokeLicenseKey = useCallback(
    async (keyId: number) => {
      const res = await agencyRequest<{ workspace?: AgencyPortalWorkspacePayload }>(
        `/api/agency/license-keys/${keyId}/revoke`,
        { method: 'PATCH' }
      );
      if (res.ok && res.data?.workspace) setWorkspace(res.data.workspace);
      return { ok: res.ok, error: res.error };
    },
    [agencyRequest]
  );

  const createCampaign = useCallback(
    async (input: { label: string; channel?: string; utmCampaign?: string }) => {
      const res = await agencyRequest<{ workspace?: AgencyPortalWorkspacePayload }>(
        '/api/agency/campaigns',
        { method: 'POST', body: input }
      );
      if (res.ok && res.data?.workspace) setWorkspace(res.data.workspace);
      return { ok: res.ok, error: res.error };
    },
    [agencyRequest]
  );

  const requestPayout = useCallback(
    async (input: {
      amountUsd: number;
      payoutMethod?: 'usdc' | 'bank' | 'wise';
      payoutAddress?: string;
      note?: string;
    }) => {
      const res = await agencyRequest<{ workspace?: AgencyPortalWorkspacePayload }>(
        '/api/agency/payout-requests',
        { method: 'POST', body: input }
      );
      if (res.ok && res.data?.workspace) setWorkspace(res.data.workspace);
      return { ok: res.ok, error: res.error };
    },
    [agencyRequest]
  );

  return (
    <AgencyAuthContext.Provider
      value={{
        token,
        workspace,
        loading,
        error,
        whiteLabelPartner,
        partnerRef,
        campaignSlug,
        pendingLicenseKey,
        licensePreview,
        licensePreviewLoading,
        initialAgencyPortalRequested: initial.agencyRequested,
        setPendingLicenseKey,
        clearPendingLicenseKey,
        clearError,
        registerAgency,
        loginAgency,
        logoutAgency,
        refreshWorkspace,
        updateProfile,
        updateWhiteLabel,
        mintLicenseKeys,
        revokeLicenseKey,
        createCampaign,
        requestPayout,
      }}
    >
      {children}
    </AgencyAuthContext.Provider>
  );
};

export function useAgencyAuth() {
  const ctx = useContext(AgencyAuthContext);
  if (!ctx) {
    throw new Error('useAgencyAuth must be used inside AgencyAuthProvider');
  }
  return ctx;
}
