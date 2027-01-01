import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import { useAuth } from './AuthContext.tsx';
import { useAgencyAuth } from './AgencyAuthContext.tsx';
import { siteFetch, useSiteAccess } from './SiteAccessContext.tsx';
import {
  CANONICAL_FEATURES,
  FeatureKey,
  MemberSessionPayload,
  PackageSlug,
  ResolvedFeatureAccess,
} from '../types/access.ts';
import type { RbacPermissionKey } from '../types/rbac.ts';

export type WorkspaceDisabledFeatures = Partial<Record<FeatureKey, boolean>>;

export interface InvitePreview {
  valid: boolean;
  code?: string;
  label?: string;
  assignedPackageSlug?: PackageSlug;
  assignedPackageName?: string;
  reason?: string;
}

export interface CouponPreview {
  valid: boolean;
  code?: string;
  label?: string;
  couponType?: 'access' | 'discount';
  discountPct?: number;
  appliesToPackage?: 'all' | 'pro' | 'vip';
  targetPackageSlug?: PackageSlug;
  targetPackageName?: string;
  originalAmountUsd?: number;
  discountAmountUsd?: number;
  finalAmountUsd?: number;
  reason?: string;
}

interface AccessControlContextValue {
  session: MemberSessionPayload | null;
  loading: boolean;
  error: string | null;
  errorCode: string | null;
  pendingInviteCode: string | null;
  invitePreview: InvitePreview | null;
  pendingCouponCode: string;
  couponPreview: CouponPreview | null;
  couponPreviewLoading: boolean;
  isAdmin: boolean;
  isAppTester: boolean;
  isSuspended: boolean;
  localDisabledFeatures: WorkspaceDisabledFeatures;
  hasFeature: (key: FeatureKey) => boolean;
  hasRbacPermission: (key: RbacPermissionKey) => boolean;
  isServerAuthorizedFeature: (key: FeatureKey) => boolean;
  setLocalFeatureEnabled: (key: FeatureKey, enabled: boolean) => void;
  setAllLocalFeaturesEnabled: (enabled: boolean) => void;
  getFeatureAccess: (key: FeatureKey) => ResolvedFeatureAccess | null;
  refreshAccess: (forceTokenRefresh?: boolean) => Promise<void>;
  applySessionPayload: (next: MemberSessionPayload) => void;
  setPendingCouponCode: (code: string) => void;
  clearPendingCoupon: () => void;
  redeemCoupon: (code: string) => Promise<{ ok: boolean; message?: string; error?: string }>;
  redeemLicenseKey: (keyCode: string) => Promise<{ ok: boolean; message?: string; error?: string }>;
  submitUpgradeRequest: (
    requestedPackageSlug: PackageSlug,
    note?: string
  ) => Promise<{ ok: boolean; error?: string }>;
  clearPendingInvite: () => void;
}

const AccessControlContext = createContext<AccessControlContextValue | null>(null);

const INVITE_STORAGE_KEY = 'qubrix_pending_invite_code';
const COUPON_STORAGE_KEY = 'qubrix_pending_coupon_code';
const WORKSPACE_DISABLED_FEATURES_KEY = 'qubrix_workspace_disabled_features_v1';

function readStoredDisabledFeatures(): WorkspaceDisabledFeatures {
  if (typeof window === 'undefined') return {};
  try {
    const raw = window.localStorage.getItem(WORKSPACE_DISABLED_FEATURES_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as Record<string, unknown>;
    if (!parsed || typeof parsed !== 'object') return {};
    const next: WorkspaceDisabledFeatures = {};
    for (const def of CANONICAL_FEATURES) {
      if (parsed[def.key] === true) {
        next[def.key] = true;
      }
    }
    return next;
  } catch {
    return {};
  }
}

function extractInitialCode(paramName: string, storageKey: string): string | null {
  if (typeof window === 'undefined') return null;
  try {
    const params = new URLSearchParams(window.location.search);
    const urlCode = params.get(paramName)?.trim();
    if (urlCode) {
      sessionStorage.setItem(storageKey, urlCode);
      params.delete(paramName);
      const nextSearch = params.toString();
      const nextUrl = `${window.location.pathname}${nextSearch ? `?${nextSearch}` : ''}${window.location.hash}`;
      window.history.replaceState({}, '', nextUrl);
      return urlCode;
    }
    return sessionStorage.getItem(storageKey);
  } catch {
    return null;
  }
}

export const AccessControlProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const { user, loading: authLoading, getToken } = useAuth();
  const { clearPersonalToken } = useSiteAccess();
  const {
    pendingLicenseKey,
    partnerRef,
    campaignSlug,
    clearPendingLicenseKey,
  } = useAgencyAuth();

  const [session, setSession] = useState<MemberSessionPayload | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [errorCode, setErrorCode] = useState<string | null>(null);
  const [pendingInviteCode, setPendingInviteCode] = useState<string | null>(() =>
    extractInitialCode('invite', INVITE_STORAGE_KEY)
  );
  const [invitePreview, setInvitePreview] = useState<InvitePreview | null>(null);

  const [pendingCouponCode, setPendingCouponCodeState] = useState<string>(
    () => extractInitialCode('coupon', COUPON_STORAGE_KEY) || ''
  );
  const [couponPreview, setCouponPreview] = useState<CouponPreview | null>(null);
  const [couponPreviewLoading, setCouponPreviewLoading] = useState(false);
  const [localDisabledFeatures, setLocalDisabledFeatures] = useState<WorkspaceDisabledFeatures>(() =>
    readStoredDisabledFeatures()
  );

  const setPendingCouponCode = useCallback((raw: string) => {
    const cleaned = raw.toUpperCase();
    setPendingCouponCodeState(cleaned);
    try {
      if (cleaned.trim()) {
        sessionStorage.setItem(COUPON_STORAGE_KEY, cleaned.trim());
      } else {
        sessionStorage.removeItem(COUPON_STORAGE_KEY);
      }
    } catch {
      // ignore storage errors
    }
  }, []);

  const clearPendingInvite = useCallback(() => {
    setPendingInviteCode(null);
    setInvitePreview(null);
    try {
      sessionStorage.removeItem(INVITE_STORAGE_KEY);
    } catch {
      // ignore storage failure
    }
  }, []);

  const clearPendingCoupon = useCallback(() => {
    setPendingCouponCodeState('');
    setCouponPreview(null);
    try {
      sessionStorage.removeItem(COUPON_STORAGE_KEY);
    } catch {
      // ignore storage failure
    }
  }, []);

  // Load safe public invite preview whenever an invite code is attached
  useEffect(() => {
    if (!pendingInviteCode) {
      setInvitePreview(null);
      return;
    }
    let cancelled = false;
    fetch(`/api/invites/preview/${encodeURIComponent(pendingInviteCode)}`)
      .then((res) => res.json())
      .then((json: InvitePreview) => {
        if (!cancelled) setInvitePreview(json);
      })
      .catch(() => {
        if (!cancelled) setInvitePreview(null);
      });
    return () => {
      cancelled = true;
    };
  }, [pendingInviteCode]);

  // Debounced public preview for pending coupon code entered on Sign-In/Sign-Up or ?coupon= URL
  useEffect(() => {
    const trimmed = pendingCouponCode.trim();
    if (trimmed.length < 3) {
      setCouponPreview(null);
      setCouponPreviewLoading(false);
      return;
    }
    let cancelled = false;
    setCouponPreviewLoading(true);
    const timer = setTimeout(() => {
      fetch(`/api/coupons/preview/${encodeURIComponent(trimmed)}`)
        .then((res) => res.json())
        .then((json: CouponPreview) => {
          if (!cancelled) setCouponPreview(json);
        })
        .catch(() => {
          if (!cancelled) setCouponPreview(null);
        })
        .finally(() => {
          if (!cancelled) setCouponPreviewLoading(false);
        });
    }, 260);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [pendingCouponCode]);

  const refreshAccess = useCallback(
    async (forceTokenRefresh = false) => {
      if (!user) {
        setSession(null);
        setLoading(false);
        setError(null);
        setErrorCode(null);
        return;
      }
      setLoading(true);
      setError(null);
      setErrorCode(null);
      try {
        let token = await getToken(forceTokenRefresh);
        if (!token) {
          token = await getToken(true);
        }
        if (!token) {
          setSession(null);
          setLoading(false);
          return;
        }

        const trimmedCoupon = pendingCouponCode.trim();
        const trimmedLicense = pendingLicenseKey.trim();
        const postBootstrap = (bearer: string) =>
          siteFetch('/api/auth/bootstrap', {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              Authorization: `Bearer ${bearer}`,
            },
            body: JSON.stringify({
              ...(pendingInviteCode ? { inviteCode: pendingInviteCode } : {}),
              ...(trimmedCoupon ? { couponCode: trimmedCoupon } : {}),
              ...(trimmedLicense ? { licenseKey: trimmedLicense } : {}),
              ...(partnerRef ? { partnerRef } : {}),
              ...(campaignSlug ? { campaignSlug } : {}),
            }),
          });

        let res = await postBootstrap(token);
        if (res.status === 401 && !forceTokenRefresh) {
          const cloned = (await res.clone().json().catch(() => null)) as { code?: string } | null;
          if (cloned?.code !== 'SESSION_REVOKED') {
            const freshToken = await getToken(true);
            if (freshToken) {
              token = freshToken;
              res = await postBootstrap(freshToken);
            }
          }
        }

        // Retry transiently if Cloud SQL or backend container is waking up on cold start (503)
        for (const delayMs of [900, 1800]) {
          if (res.status !== 503) break;
          await new Promise((r) => setTimeout(r, delayMs));
          const currentBearer = (await getToken(false)) || token;
          res = await postBootstrap(currentBearer);
        }

        if (!res.ok) {
          const body = (await res.json().catch(() => ({}))) as { error?: string; code?: string };
          setErrorCode(body.code || null);
          throw new Error(body.error || `Failed to load member permissions (${res.status})`);
        }

        const payload = (await res.json()) as MemberSessionPayload;
        setSession(payload);
        setErrorCode(null);

        if (pendingInviteCode && (payload.redeemedInvite || payload.user.invitedByCode)) {
          clearPendingInvite();
        }
        if (trimmedCoupon && payload.redeemedCoupon) {
          clearPendingCoupon();
        }
        if (trimmedLicense && payload.package.slug !== 'free') {
          clearPendingLicenseKey();
        }
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Unable to synchronize member permissions.');
      } finally {
        setLoading(false);
      }
    },
    [
      user,
      getToken,
      pendingInviteCode,
      pendingCouponCode,
      pendingLicenseKey,
      partnerRef,
      campaignSlug,
      clearPendingInvite,
      clearPendingCoupon,
      clearPendingLicenseKey,
    ]
  );

  useEffect(() => {
    if (authLoading) return;
    if (!user) {
      clearPersonalToken();
      setSession(null);
      setLoading(false);
      return;
    }
    refreshAccess();
  }, [authLoading, user, clearPersonalToken, refreshAccess]);

  const silentSyncAccess = useCallback(async () => {
    if (!user) return;
    try {
      const token = await getToken();
      if (!token) return;
      const res = await siteFetch('/api/auth/me', {
        headers: { Authorization: `Bearer ${token}` },
      });
      if (!res.ok) return;
      const payload = (await res.json()) as MemberSessionPayload;
      setSession(payload);
    } catch {
      // background sync errors are non-fatal
    }
  }, [user, getToken]);

  useEffect(() => {
    if (authLoading || !user) return;
    const handleVisibilityOrFocus = () => {
      if (document.visibilityState === 'visible') {
        void silentSyncAccess();
      }
    };
    window.addEventListener('focus', handleVisibilityOrFocus);
    document.addEventListener('visibilitychange', handleVisibilityOrFocus);
    const interval = window.setInterval(() => {
      if (document.visibilityState === 'visible') {
        void silentSyncAccess();
      }
    }, 25000);
    return () => {
      window.removeEventListener('focus', handleVisibilityOrFocus);
      document.removeEventListener('visibilitychange', handleVisibilityOrFocus);
      window.clearInterval(interval);
    };
  }, [authLoading, user, silentSyncAccess]);

  const applySessionPayload = useCallback((next: MemberSessionPayload) => {
    setSession(next);
  }, []);

  const persistDisabledFeatures = useCallback((next: WorkspaceDisabledFeatures) => {
    try {
      if (Object.keys(next).length === 0) {
        window.localStorage.removeItem(WORKSPACE_DISABLED_FEATURES_KEY);
      } else {
        window.localStorage.setItem(WORKSPACE_DISABLED_FEATURES_KEY, JSON.stringify(next));
      }
    } catch {
      // ignore storage failure
    }
  }, []);

  const setLocalFeatureEnabled = useCallback(
    (key: FeatureKey, enabled: boolean) => {
      setLocalDisabledFeatures((prev) => {
        const next: WorkspaceDisabledFeatures = { ...prev };
        if (enabled) {
          delete next[key];
        } else {
          next[key] = true;
        }
        persistDisabledFeatures(next);
        return next;
      });
    },
    [persistDisabledFeatures]
  );

  const setAllLocalFeaturesEnabled = useCallback(
    (enabled: boolean) => {
      const next: WorkspaceDisabledFeatures = {};
      if (!enabled) {
        for (const def of CANONICAL_FEATURES) {
          next[def.key] = true;
        }
      }
      persistDisabledFeatures(next);
      setLocalDisabledFeatures(next);
    },
    [persistDisabledFeatures]
  );

  const isServerAuthorizedFeature = useCallback(
    (key: FeatureKey): boolean => {
      if (!session) return false;
      if (session.isSuspended && !session.isAdmin) return false;
      if (session.isAdmin) return true;
      return Boolean(session.features?.[key]?.enabled);
    },
    [session]
  );

  const hasFeature = useCallback(
    (key: FeatureKey): boolean => {
      if (localDisabledFeatures[key] === true) return false;
      return isServerAuthorizedFeature(key);
    },
    [localDisabledFeatures, isServerAuthorizedFeature]
  );

  const hasRbacPermission = useCallback(
    (key: RbacPermissionKey): boolean => {
      if (!session) return false;
      if (session.isAdmin) return true;
      if (session.isSuspended) return false;
      return Boolean(session.rbac?.permissions?.[key]);
    },
    [session]
  );

  const getFeatureAccess = useCallback(
    (key: FeatureKey): ResolvedFeatureAccess | null => {
      if (!session) return null;
      return session.features?.[key] ?? null;
    },
    [session]
  );

  const redeemCoupon = useCallback(
    async (rawCode: string): Promise<{ ok: boolean; message?: string; error?: string }> => {
      try {
        const token = await getToken();
        if (!token) return { ok: false, error: 'Please sign in first.' };
        const res = await siteFetch('/api/coupons/redeem', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${token}`,
          },
          body: JSON.stringify({ code: rawCode.trim() }),
        });
        const body = await res.json().catch(() => ({}));
        if (!res.ok) {
          return { ok: false, error: body.error || `Coupon redemption failed (${res.status})` };
        }
        if (body.session) {
          setSession(body.session as MemberSessionPayload);
        } else {
          await refreshAccess();
        }
        clearPendingCoupon();
        return { ok: true, message: body.message || 'Tier access activated!' };
      } catch (err) {
        return {
          ok: false,
          error: err instanceof Error ? err.message : 'Network error redeeming coupon code.',
        };
      }
    },
    [getToken, refreshAccess, clearPendingCoupon]
  );

  const redeemLicenseKey = useCallback(
    async (rawKey: string): Promise<{ ok: boolean; message?: string; error?: string }> => {
      try {
        const token = await getToken();
        if (!token) return { ok: false, error: 'Please sign in first.' };
        const res = await siteFetch('/api/license-keys/redeem', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${token}`,
          },
          body: JSON.stringify({ keyCode: rawKey.trim().toUpperCase() }),
        });
        const body = await res.json().catch(() => ({}));
        if (!res.ok) {
          return { ok: false, error: body.error || `License key redemption failed (${res.status})` };
        }
        if (body.session) {
          setSession(body.session as MemberSessionPayload);
        } else {
          await refreshAccess();
        }
        clearPendingLicenseKey();
        return { ok: true, message: body.message || 'Agency license key activated!' };
      } catch (err) {
        return {
          ok: false,
          error: err instanceof Error ? err.message : 'Network error redeeming license key.',
        };
      }
    },
    [getToken, refreshAccess, clearPendingLicenseKey]
  );

  const submitUpgradeRequest = useCallback(
    async (requestedPackageSlug: PackageSlug, note = '') => {
      try {
        const token = await getToken();
        if (!token) return { ok: false, error: 'Please sign in first.' };
        const res = await siteFetch('/api/packages/upgrade-request', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${token}`,
          },
          body: JSON.stringify({ requestedPackageSlug, note }),
        });
        const body = await res.json().catch(() => ({}));
        if (!res.ok) {
          return { ok: false, error: body.error || `Upgrade request failed (${res.status})` };
        }
        await refreshAccess();
        return { ok: true };
      } catch (err) {
        return {
          ok: false,
          error: err instanceof Error ? err.message : 'Network error submitting upgrade request.',
        };
      }
    },
    [getToken, refreshAccess]
  );

  return (
    <AccessControlContext.Provider
      value={{
        session,
        loading,
        error,
        errorCode,
        pendingInviteCode,
        invitePreview,
        pendingCouponCode,
        couponPreview,
        couponPreviewLoading,
        isAdmin: Boolean(session?.isAdmin),
        isAppTester: Boolean(session && !session.isAdmin && session.user?.role === 'apptester'),
        isSuspended: Boolean(session?.isSuspended && !session?.isAdmin),
        localDisabledFeatures,
        hasFeature,
        hasRbacPermission,
        isServerAuthorizedFeature,
        setLocalFeatureEnabled,
        setAllLocalFeaturesEnabled,
        getFeatureAccess,
        refreshAccess,
        applySessionPayload,
        setPendingCouponCode,
        clearPendingCoupon,
        redeemCoupon,
        redeemLicenseKey,
        submitUpgradeRequest,
        clearPendingInvite,
      }}
    >
      {children}
    </AccessControlContext.Provider>
  );
};

export function useAccessControl() {
  const ctx = useContext(AccessControlContext);
  if (!ctx) {
    throw new Error('useAccessControl must be used inside AccessControlProvider');
  }
  return ctx;
}
