import { createContext, useContext, useEffect, useMemo, useState } from 'react';
import { translations, Locale, locales } from './translations';

export type I18nContextValue = {
  locale: Locale;
  setLocale: (locale: Locale) => void;
  t: (key: string, params?: Record<string, string | number>) => string;
};

const defaultLocale: Locale = 'en';

const defaultValue: I18nContextValue = {
  locale: defaultLocale,
  setLocale: () => {},
  t: (key) => key,
};

const I18nContext = createContext<I18nContextValue>(defaultValue);

/** Un testo in una lingua precisa, anche diversa da quella dell'interfaccia. */
export function translateIn(locale: Locale, key: string, params?: Record<string, string | number>) {
  return interpolate(translations[locale][key] ?? translations[defaultLocale][key] ?? key, params);
}

/** Dove si salva la lingua scelta esplicitamente dalla persona. */
export const CHOSEN_KEY = 'elayra.locale.chosen';
/** Lingua dichiarata quando né la scelta né il browser indicano una lingua supportata. */
export const FALLBACK_LOCALE: Locale = 'it';

/**
 * La lingua con cui parte l'app: scelta esplicita salvata > prima lingua del browser supportata > italiano.
 * La vecchia chiave 'locale' non conta come scelta: veniva salvata da sola anche senza che la persona scegliesse.
 */
export function initialLocale(): Locale {
  if (typeof window === 'undefined') return FALLBACK_LOCALE;
  try {
    const chosen = window.localStorage.getItem(CHOSEN_KEY) as Locale | null;
    if (chosen && locales.includes(chosen)) return chosen;
  } catch {
    /* archivio non disponibile */
  }
  const nav = window.navigator;
  const wanted = nav?.languages?.length ? nav.languages : [nav?.language ?? ''];
  for (const tag of wanted) {
    const base = tag.toLowerCase().split('-')[0] as Locale;
    if (locales.includes(base)) return base;
  }
  return FALLBACK_LOCALE;
}

function interpolate(value: string, params?: Record<string, string | number>) {
  if (!params) return value;
  return Object.entries(params).reduce((result, [key, paramValue]) => {
    return result.replace(new RegExp(`{{\\s*${key}\\s*}}`, 'g'), String(paramValue));
  }, value);
}

export function I18nProvider({ children }: { children: React.ReactNode }) {
  const [locale, setLocaleState] = useState<Locale>(() => initialLocale());

  // 'locale' resta la lingua corrente, letta anche da lib/api per il server.
  useEffect(() => {
    try {
      window.localStorage.setItem('locale', locale);
    } catch {
      /* archivio non disponibile: si continua in memoria */
    }
  }, [locale]);

  /** Solo una scelta fatta dalla persona viene ricordata come scelta. */
  const setLocale = (next: Locale) => {
    try {
      window.localStorage.setItem(CHOSEN_KEY, next);
    } catch {
      /* idem */
    }
    setLocaleState(next);
  };

  const t = (key: string, params?: Record<string, string | number>) => {
    const value = translations[locale][key] ?? translations[defaultLocale][key] ?? key;
    return interpolate(value, params);
  };

  const value = useMemo(
    () => ({ locale, setLocale, t }),
    [locale]
  );

  return <I18nContext.Provider value={value}>{children}</I18nContext.Provider>;
}

export function useTranslation() {
  return useContext(I18nContext);
}
