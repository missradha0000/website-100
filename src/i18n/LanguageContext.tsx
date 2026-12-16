import {
  createContext,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from 'react';
import {
  LANGUAGES,
  getLanguageOption,
  getTranslations,
  type LanguageCode,
  type LanguageOption,
  type UITranslations,
} from './languages';

const STORAGE_KEY = 'tveezal_sutra_lang';

interface LanguageContextValue {
  lang: LanguageCode;
  language: LanguageOption;
  setLang: (code: LanguageCode) => void;
  t: UITranslations;
  languages: LanguageOption[];
}

const LanguageContext = createContext<LanguageContextValue | null>(null);

function getInitialLanguage(): LanguageCode {
  if (typeof window === 'undefined') return 'en';
  try {
    const saved = window.localStorage.getItem(STORAGE_KEY) as LanguageCode | null;
    if (saved && LANGUAGES.some((l) => l.code === saved)) {
      return saved;
    }
  } catch {
    // ignore storage errors
  }
  return 'en';
}

export function LanguageProvider({ children }: { children: ReactNode }) {
  const [lang, setLangState] = useState<LanguageCode>(() => getInitialLanguage());

  const language = useMemo(() => getLanguageOption(lang), [lang]);
  const t = useMemo(() => getTranslations(lang), [lang]);

  useEffect(() => {
    if (typeof document !== 'undefined') {
      document.documentElement.lang = language.code;
      document.documentElement.dir = language.rtl ? 'rtl' : 'ltr';
    }
    try {
      window.localStorage.setItem(STORAGE_KEY, language.code);
    } catch {
      // ignore storage errors
    }
  }, [language]);

  const setLang = (code: LanguageCode) => {
    if (LANGUAGES.some((l) => l.code === code)) {
      setLangState(code);
    }
  };

  const value = useMemo<LanguageContextValue>(
    () => ({ lang, language, setLang, t, languages: LANGUAGES }),
    [lang, language, t]
  );

  return (
    <LanguageContext.Provider value={value}>{children}</LanguageContext.Provider>
  );
}

export function useLanguage(): LanguageContextValue {
  const ctx = useContext(LanguageContext);
  if (!ctx) {
    throw new Error('useLanguage must be used inside LanguageProvider');
  }
  return ctx;
}
