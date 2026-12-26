import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from 'react';

export type Locale = 'zh' | 'en';
export type LocalePreference = 'auto' | Locale;

const LOCALE_STORAGE_KEY = 'pulsehid-locale-pref-v1';

function readQueryLocale(): Locale | null {
  if (typeof window === 'undefined') return null;
  try {
    const params = new URLSearchParams(window.location.search);
    const raw = params.get('lang')?.toLowerCase();
    if (raw === 'en' || raw === 'en-us' || raw === 'en-gb') return 'en';
    if (raw === 'zh' || raw === 'zh-cn' || raw === 'zh-hans') return 'zh';
  } catch {
    // ignore
  }
  return null;
}

export function detectSystemLocale(): Locale {
  if (typeof navigator === 'undefined') return 'en';
  const lang = (navigator.language || navigator.languages?.[0] || 'en').toLowerCase();
  return lang.startsWith('zh') ? 'zh' : 'en';
}

export function loadSavedLocalePref(): LocalePreference {
  const query = readQueryLocale();
  if (query) return query;
  try {
    const saved = localStorage.getItem(LOCALE_STORAGE_KEY);
    if (saved === 'auto' || saved === 'zh' || saved === 'en') return saved;
  } catch {
    // ignore
  }
  return 'auto';
}

export interface I18nContextValue {
  locale: Locale;
  localePref: LocalePreference;
  isEn: boolean;
  setLocalePref: (next: LocalePreference) => void;
  /** Compact inline bilingual selector: pick(chinese, english) */
  pick: <T = string>(zh: T, en: T) => T;
}

const I18nContext = createContext<I18nContextValue>({
  locale: 'en',
  localePref: 'auto',
  isEn: true,
  setLocalePref: () => {},
  pick: (_zh, en) => en,
});

export function I18nProvider({ children }: { children: ReactNode }) {
  const [localePref, setLocalePrefState] = useState<LocalePreference>(loadSavedLocalePref);
  const [systemLocale, setSystemLocale] = useState<Locale>(detectSystemLocale);

  useEffect(() => {
    const onLangChange = () => setSystemLocale(detectSystemLocale());
    window.addEventListener('languagechange', onLangChange);
    return () => window.removeEventListener('languagechange', onLangChange);
  }, []);

  const locale: Locale = localePref === 'auto' ? systemLocale : localePref;
  const isEn = locale === 'en';

  useEffect(() => {
    document.documentElement.lang = isEn ? 'en' : 'zh-CN';
    document.title = isEn
      ? 'PulseHID — Open-Source macOS & WebHID Peripheral Hub'
      : 'PulseHID — 开源 macOS & WebHID 外设驱动中枢';
  }, [isEn]);

  const setLocalePref = useCallback((next: LocalePreference) => {
    setLocalePrefState(next);
    try {
      localStorage.setItem(LOCALE_STORAGE_KEY, next);
    } catch {
      // ignore
    }
  }, []);

  const pick = useCallback(<T = string>(zh: T, en: T): T => (isEn ? en : zh), [isEn]);

  const value = useMemo<I18nContextValue>(
    () => ({ locale, localePref, isEn, setLocalePref, pick }),
    [isEn, locale, localePref, pick, setLocalePref],
  );

  return <I18nContext.Provider value={value}>{children}</I18nContext.Provider>;
}

export function useI18n(): I18nContextValue {
  return useContext(I18nContext);
}
