import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import { dedupedFetchJson, invalidateClientCache } from '../utils/fastCache.ts';

export interface BrandingAssetItem {
  filename: string;
  url: string;
  label: string;
  slot: string;
  mimeType: string;
  sizeBytes: number;
  uploadedAt: string;
}

export interface SiteBrandingConfig {
  brandName: string;
  tagline: string;
  primaryColor: string;
  secondaryColor: string;
  goldAccentColor: string;
  lightBgColor: string;
  darkBgColor: string;
  displayFont: string;
  bodyFont: string;
  darkLogoUrl: string;
  lightLogoUrl: string;
  alternateLogoUrl: string;
  transparentMarkUrl: string;
  faviconUrl: string;
  loginBannerUrl: string;
  gallery: BrandingAssetItem[];
  updatedAt: string;
}

export const DEFAULT_BRANDING_CONFIG: SiteBrandingConfig = {
  brandName: 'Qubrix',
  tagline: 'by Zorted Labs',
  primaryColor: '#2563eb',
  secondaryColor: '#0ea5e9',
  goldAccentColor: '#e5b96e',
  lightBgColor: '#f4f6f9',
  darkBgColor: '#070a11',
  displayFont: 'Plus Jakarta Sans',
  bodyFont: 'DM Sans',
  darkLogoUrl: '',
  lightLogoUrl: '',
  alternateLogoUrl: '',
  transparentMarkUrl: '',
  faviconUrl: '',
  loginBannerUrl: '',
  gallery: [],
  updatedAt: '',
};

const BRANDING_STORAGE_KEY = 'qubrix_branding_cache_v1';

const GOOGLE_FONT_URLS = new Map<string, string>([
  ['Plus Jakarta Sans', 'Plus+Jakarta+Sans:wght@400;600;700;800'],
  ['DM Sans', 'DM+Sans:wght@400;500;600;700'],
  ['Outfit', 'Outfit:wght@400;600;700;800'],
  ['Manrope', 'Manrope:wght@400;600;700;800'],
  ['Bricolage Grotesque', 'Bricolage+Grotesque:wght@400;600;700;800'],
  ['Public Sans', 'Public+Sans:wght@400;500;600;700'],
  ['Playfair Display', 'Playfair+Display:wght@400;600;700'],
  ['Fraunces', 'Fraunces:wght@400;600;700'],
  ['Lora', 'Lora:wght@400;600;700'],
  ['Urbanist', 'Urbanist:wght@400;600;700;800'],
]);

function ensureGoogleFontLoaded(fontName: string) {
  if (typeof document === 'undefined') return;
  const spec = GOOGLE_FONT_URLS.get(fontName);
  if (!spec) return;
  const id = `qb-dyn-font-${fontName.toLowerCase().replace(/\s+/g, '-')}`;
  if (document.getElementById(id)) return;
  const link = document.createElement('link');
  link.id = id;
  link.rel = 'stylesheet';
  link.href = `https://fonts.googleapis.com/css2?family=${spec}&display=swap`;
  document.head.appendChild(link);
}

function applyBrandingToDocument(b: SiteBrandingConfig) {
  if (typeof document === 'undefined') return;
  const root = document.documentElement;
  if (/^#[0-9a-fA-F]{6}$/.test(b.primaryColor)) {
    root.style.setProperty('--qb-accent', b.primaryColor);
  }
  if (/^#[0-9a-fA-F]{6}$/.test(b.goldAccentColor)) {
    root.style.setProperty('--qb-gold', b.goldAccentColor);
  }
  if (b.displayFont) {
    ensureGoogleFontLoaded(b.displayFont);
    root.style.setProperty('--font-display', `"${b.displayFont}", system-ui, sans-serif`);
  }
  if (b.bodyFont) {
    ensureGoogleFontLoaded(b.bodyFont);
    root.style.setProperty('--font-sans', `"${b.bodyFont}", system-ui, sans-serif`);
  }
  let iconLink = document.querySelector<HTMLLinkElement>('link[rel="icon"]');
  if (!iconLink) {
    iconLink = document.createElement('link');
    iconLink.rel = 'icon';
    iconLink.type = 'image/svg+xml';
    document.head.appendChild(iconLink);
  }
  iconLink.type = 'image/svg+xml';
  iconLink.href = '/icon.svg';
}

function readCachedBranding(): SiteBrandingConfig {
  if (typeof window === 'undefined') return DEFAULT_BRANDING_CONFIG;
  try {
    const raw = window.localStorage.getItem(BRANDING_STORAGE_KEY);
    if (!raw) return DEFAULT_BRANDING_CONFIG;
    return { ...DEFAULT_BRANDING_CONFIG, ...(JSON.parse(raw) as Partial<SiteBrandingConfig>) };
  } catch {
    return DEFAULT_BRANDING_CONFIG;
  }
}

interface BrandingContextValue {
  branding: SiteBrandingConfig;
  setBranding: (next: SiteBrandingConfig) => void;
  refreshBranding: (force?: boolean) => Promise<void>;
}

const BrandingContext = createContext<BrandingContextValue>({
  branding: DEFAULT_BRANDING_CONFIG,
  setBranding: () => {},
  refreshBranding: async () => {},
});

export const BrandingProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [branding, setBrandingState] = useState<SiteBrandingConfig>(() => {
    const initial = readCachedBranding();
    applyBrandingToDocument(initial);
    return initial;
  });

  const setBranding = useCallback((next: SiteBrandingConfig) => {
    const merged = { ...DEFAULT_BRANDING_CONFIG, ...next };
    setBrandingState(merged);
    applyBrandingToDocument(merged);
    invalidateClientCache('branding:');
    try {
      window.localStorage.setItem(BRANDING_STORAGE_KEY, JSON.stringify(merged));
    } catch {
      // ignore
    }
  }, []);

  const refreshBranding = useCallback(
    async (force = false) => {
      if (force) invalidateClientCache('branding:');
      try {
        const data = await dedupedFetchJson<{ branding?: Partial<SiteBrandingConfig> }>(
          'branding:primary',
          async () => {
            const res = await fetch('/api/branding');
            if (!res.ok) throw new Error('Failed to load branding');
            return (await res.json()) as { branding?: Partial<SiteBrandingConfig> };
          },
          30_000
        );
        if (data?.branding) {
          const merged = { ...DEFAULT_BRANDING_CONFIG, ...data.branding };
          setBrandingState(merged);
          applyBrandingToDocument(merged);
          try {
            window.localStorage.setItem(BRANDING_STORAGE_KEY, JSON.stringify(merged));
          } catch {
            // ignore
          }
        }
      } catch {
        // retain cached/default branding silently
      }
    },
    []
  );

  useEffect(() => {
    void refreshBranding(false);
  }, [refreshBranding]);

  return (
    <BrandingContext.Provider value={{ branding, setBranding, refreshBranding }}>
      {children}
    </BrandingContext.Provider>
  );
};

export function useBranding(): BrandingContextValue {
  return useContext(BrandingContext);
}
