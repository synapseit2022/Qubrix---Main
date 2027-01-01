import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import {
  getLanguageMeta,
  isSupportedLanguage,
  LANGUAGE_OPTIONS,
  TRANSLATIONS,
  type SupportedLanguage,
  type TranslationDict,
} from '../i18n/translations.ts';

const LANG_STORAGE_KEY = 'qubrix_lang_v1';

interface LanguageContextValue {
  lang: SupportedLanguage;
  dir: 'ltr' | 'rtl';
  t: TranslationDict;
  options: typeof LANGUAGE_OPTIONS;
  setLanguage: (next: SupportedLanguage, options?: { syncToken?: string | null }) => void;
  syncFromServer: (token: string) => Promise<void>;
}

const LanguageContext = createContext<LanguageContextValue>({
  lang: 'en',
  dir: 'ltr',
  t: TRANSLATIONS.en,
  options: LANGUAGE_OPTIONS,
  setLanguage: () => {},
  syncFromServer: async () => {},
});

function readStoredLang(): SupportedLanguage {
  if (typeof window === 'undefined') return 'en';
  try {
    const raw = window.localStorage.getItem(LANG_STORAGE_KEY);
    if (isSupportedLanguage(raw)) return raw;
  } catch {
    // ignore storage access issues
  }
  return 'en';
}

function applyLangToDocument(lang: SupportedLanguage) {
  if (typeof document === 'undefined') return;
  const meta = getLanguageMeta(lang);
  document.documentElement.lang = meta.code;
  document.documentElement.dir = meta.dir;
}

export const LanguageProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [lang, setLangState] = useState<SupportedLanguage>(() => {
    const initial = readStoredLang();
    applyLangToDocument(initial);
    return initial;
  });

  useEffect(() => {
    applyLangToDocument(lang);
    try {
      window.localStorage.setItem(LANG_STORAGE_KEY, lang);
    } catch {
      // ignore storage issues
    }
  }, [lang]);

  const setLanguage = useCallback(
    (next: SupportedLanguage, opts?: { syncToken?: string | null }) => {
      if (!isSupportedLanguage(next)) return;
      setLangState(next);
      try {
        window.localStorage.setItem(LANG_STORAGE_KEY, next);
      } catch {
        // ignore
      }
      if (opts?.syncToken) {
        fetch('/api/account/language', {
          method: 'PATCH',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${opts.syncToken}`,
          },
          body: JSON.stringify({ lang: next }),
        }).catch(() => {});
      }
    },
    []
  );

  const syncFromServer = useCallback(async (token: string) => {
    if (!token) return;
    try {
      const res = await fetch('/api/account/language', {
        headers: { Authorization: `Bearer ${token}` },
      });
      if (!res.ok) return;
      const json = (await res.json()) as { lang?: string };
      if (isSupportedLanguage(json.lang)) {
        setLangState(json.lang);
      }
    } catch {
      // keep local preference
    }
  }, []);

  const meta = useMemo(() => getLanguageMeta(lang), [lang]);
  const t = useMemo(() => TRANSLATIONS[lang], [lang]);

  return (
    <LanguageContext.Provider
      value={{
        lang,
        dir: meta.dir,
        t,
        options: LANGUAGE_OPTIONS,
        setLanguage,
        syncFromServer,
      }}
    >
      {children}
    </LanguageContext.Provider>
  );
};

export function useLanguage(): LanguageContextValue {
  return useContext(LanguageContext);
}
