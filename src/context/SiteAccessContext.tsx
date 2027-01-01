import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import { MemberSessionPayload } from '../types/access.ts';

interface PersonalPasswordActionResult {
  ok: boolean;
  error?: string;
  code?: string;
  lockedUntil?: string | null;
  session?: MemberSessionPayload;
}

interface SiteAccessContextValue {
  personalToken: string | null;
  isPersonalUnlocked: boolean;
  lockCode: 'PERSONAL_PASSWORD_REQUIRED' | 'PERSONAL_PASSWORD_SETUP_REQUIRED' | null;
  setupPersonalPassword: (password: string) => Promise<PersonalPasswordActionResult>;
  verifyPersonalPassword: (password: string) => Promise<PersonalPasswordActionResult>;
  changePersonalPassword: (
    currentPassword: string,
    newPassword: string
  ) => Promise<PersonalPasswordActionResult>;
  lockWorkspace: () => void;
  clearPersonalToken: () => void;
  applyPersonalToken: (nextToken: string | null) => void;
}

const SiteAccessContext = createContext<SiteAccessContextValue | null>(null);

// Held strictly in JS memory (never localStorage or sessionStorage)
let inMemoryPersonalToken: string | null = null;
let nativeFetchRef: typeof window.fetch | null = null;
let fetchPatched = false;
let onPersonalLockCallback:
  | ((code: 'PERSONAL_PASSWORD_REQUIRED' | 'PERSONAL_PASSWORD_SETUP_REQUIRED') => void)
  | null = null;
let firebaseTokenProvider: (() => Promise<string | null>) | null = null;

export function registerFirebaseTokenProvider(provider: (() => Promise<string | null>) | null) {
  firebaseTokenProvider = provider;
}

function getNativeFetch(): typeof window.fetch {
  if (!nativeFetchRef && typeof window !== 'undefined' && typeof window.fetch === 'function') {
    nativeFetchRef = window.fetch.bind(window);
  }
  return nativeFetchRef ?? window.fetch.bind(window);
}

export async function siteFetch(input: RequestInfo | URL, init?: RequestInit): Promise<Response> {
  const rawFetch = getNativeFetch();
  const urlStr =
    typeof input === 'string'
      ? input
      : input instanceof URL
      ? input.href
      : input.url;

  const isSameOriginApi =
    urlStr.startsWith('/api/') ||
    (typeof window !== 'undefined' && urlStr.startsWith(`${window.location.origin}/api/`));

  if (!isSameOriginApi) {
    return rawFetch(input, init);
  }

  const headers = new Headers(
    init?.headers ?? (input instanceof Request ? input.headers : undefined)
  );
  if (inMemoryPersonalToken && !headers.has('X-Personal-Security-Token')) {
    headers.set('X-Personal-Security-Token', `Bearer ${inMemoryPersonalToken}`);
  }
  if (!headers.has('Authorization') && firebaseTokenProvider) {
    try {
      const fbToken = await firebaseTokenProvider();
      if (fbToken) {
        headers.set('Authorization', `Bearer ${fbToken}`);
      }
    } catch {
      // ignore token fetch error and proceed
    }
  }

  const res = await rawFetch(input, { ...init, headers });

  if (
    res.status === 401 &&
    !urlStr.includes('/api/account/personal-password/verify') &&
    !urlStr.includes('/api/account/personal-password/setup') &&
    !urlStr.includes('/api/auth/bootstrap') &&
    !urlStr.includes('/api/auth/me')
  ) {
    try {
      const clone = res.clone();
      const body = (await clone.json().catch(() => null)) as { code?: string } | null;
      if (
        body?.code === 'PERSONAL_PASSWORD_REQUIRED' ||
        body?.code === 'PERSONAL_PASSWORD_SETUP_REQUIRED'
      ) {
        inMemoryPersonalToken = null;
        onPersonalLockCallback?.(body.code);
      }
    } catch {
      // ignore clone parse failure
    }
  }

  return res;
}

function installSiteAccessFetchInterceptor() {
  if (typeof window === 'undefined' || fetchPatched) return;
  if (typeof window.fetch !== 'function') return;
  nativeFetchRef = window.fetch.bind(window);
  fetchPatched = true;

  try {
    const ownDesc = Object.getOwnPropertyDescriptor(window, 'fetch');
    const proto = Object.getPrototypeOf(window);
    const protoDesc = proto ? Object.getOwnPropertyDescriptor(proto, 'fetch') : undefined;
    const desc = ownDesc ?? protoDesc;

    // Only attempt to override when configurable (or absent), using defineProperty
    // because getter-only accessors throw TypeError on plain `window.fetch = ...`.
    if (!desc || desc.configurable) {
      Object.defineProperty(window, 'fetch', {
        value: siteFetch,
        writable: true,
        configurable: true,
      });
    }
  } catch {
    // Environments with non-configurable getter-only window.fetch use `siteFetch` directly.
  }
}

export function getInMemorySiteAccessToken(): string | null {
  return inMemoryPersonalToken;
}

if (typeof window !== 'undefined') {
  installSiteAccessFetchInterceptor();
}

export const SiteAccessProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [personalToken, setPersonalToken] = useState<string | null>(null);
  const [lockCode, setLockCode] = useState<
    'PERSONAL_PASSWORD_REQUIRED' | 'PERSONAL_PASSWORD_SETUP_REQUIRED' | null
  >(null);

  const applyToken = useCallback((nextToken: string | null) => {
    inMemoryPersonalToken = nextToken;
    setPersonalToken(nextToken);
    if (nextToken) {
      setLockCode(null);
    }
  }, []);

  useEffect(() => {
    onPersonalLockCallback = (code) => {
      inMemoryPersonalToken = null;
      setPersonalToken(null);
      setLockCode(code);
    };
    return () => {
      onPersonalLockCallback = null;
    };
  }, []);

  const setupPersonalPassword = useCallback(
    async (password: string): Promise<PersonalPasswordActionResult> => {
      try {
        const res = await siteFetch('/api/account/personal-password/setup', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ password }),
        });
        const json = (await res.json().catch(() => ({}))) as {
          error?: string;
          code?: string;
          token?: string;
          session?: MemberSessionPayload;
        };
        if (!res.ok || !json.token) {
          return {
            ok: false,
            error: json.error || `Setup failed (${res.status})`,
            code: json.code,
          };
        }
        applyToken(json.token);
        return { ok: true, session: json.session };
      } catch (err) {
        return {
          ok: false,
          error: err instanceof Error ? err.message : 'Unable to save personal security password.',
        };
      }
    },
    [applyToken]
  );

  const verifyPersonalPassword = useCallback(
    async (password: string): Promise<PersonalPasswordActionResult> => {
      try {
        const res = await siteFetch('/api/account/personal-password/verify', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ password }),
        });
        const json = (await res.json().catch(() => ({}))) as {
          error?: string;
          code?: string;
          token?: string;
          lockedUntil?: string | null;
          session?: MemberSessionPayload;
        };
        if (!res.ok || !json.token) {
          return {
            ok: false,
            error: json.error || 'Incorrect personal security password.',
            code: json.code,
            lockedUntil: json.lockedUntil,
          };
        }
        applyToken(json.token);
        return { ok: true, session: json.session };
      } catch (err) {
        return {
          ok: false,
          error: err instanceof Error ? err.message : 'Network error verifying personal password.',
        };
      }
    },
    [applyToken]
  );

  const changePersonalPassword = useCallback(
    async (
      currentPassword: string,
      newPassword: string
    ): Promise<PersonalPasswordActionResult> => {
      try {
        const res = await siteFetch('/api/account/personal-password/change', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ currentPassword, newPassword }),
        });
        const json = (await res.json().catch(() => ({}))) as {
          error?: string;
          code?: string;
          token?: string;
          session?: MemberSessionPayload;
        };
        if (!res.ok) {
          return {
            ok: false,
            error: json.error || 'Failed to update personal security password.',
            code: json.code,
          };
        }
        if (json.token) {
          applyToken(json.token);
        }
        return { ok: true, session: json.session };
      } catch (err) {
        return {
          ok: false,
          error: err instanceof Error ? err.message : 'Network error updating personal password.',
        };
      }
    },
    [applyToken]
  );

  const lockWorkspace = useCallback(() => {
    applyToken(null);
    setLockCode('PERSONAL_PASSWORD_REQUIRED');
  }, [applyToken]);

  const clearPersonalToken = useCallback(() => {
    applyToken(null);
    setLockCode(null);
  }, [applyToken]);

  return (
    <SiteAccessContext.Provider
      value={{
        personalToken,
        isPersonalUnlocked: Boolean(personalToken),
        lockCode,
        setupPersonalPassword,
        verifyPersonalPassword,
        changePersonalPassword,
        lockWorkspace,
        clearPersonalToken,
        applyPersonalToken: applyToken,
      }}
    >
      {children}
    </SiteAccessContext.Provider>
  );
};

export function useSiteAccess() {
  const ctx = useContext(SiteAccessContext);
  if (!ctx) {
    throw new Error('useSiteAccess must be used inside SiteAccessProvider');
  }
  return ctx;
}
