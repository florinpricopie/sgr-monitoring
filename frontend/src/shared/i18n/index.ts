import i18next from 'i18next';
import { initReactI18next, useTranslation } from 'react-i18next';
import ro from './locales/ro.json';
import en from './locales/en.json';

declare module 'i18next' {
  interface CustomTypeOptions {
    resources: { translation: typeof ro };
  }
}

const storageKey = 'sgr.language';
type Language = 'ro' | 'en';

export function savedLanguage(): Language {
  try {
    return localStorage.getItem(storageKey) === 'en' ? 'en' : 'ro';
  } catch {
    return 'ro';
  }
}

const i18n = i18next.createInstance();
void i18n.use(initReactI18next).init({
  resources: { ro: { translation: ro }, en: { translation: en satisfies typeof ro } },
  lng: savedLanguage(),
  fallbackLng: 'ro',
  interpolation: { escapeValue: false },
});

export function changeLanguage(language: Language) {
  void i18n.changeLanguage(language);
  try {
    localStorage.setItem(storageKey, language);
  } catch {
    // Switching still works when browser storage is disabled.
  }
}

function createFormats(locale: string) {
  const timeZone = 'Europe/Bucharest';
  return {
    fillFormat: new Intl.NumberFormat(locale, { style: 'percent', maximumFractionDigits: 2 }),
    timeFormat: new Intl.DateTimeFormat(locale, {
      timeZone, hour: '2-digit', minute: '2-digit', second: '2-digit', hourCycle: 'h23',
    }),
    dateFormat: new Intl.DateTimeFormat(locale, { timeZone, dateStyle: 'short', timeStyle: 'short' }),
    eventFormat: new Intl.DateTimeFormat(locale, {
      timeZone, year: 'numeric', month: 'numeric', day: 'numeric',
      hour: 'numeric', minute: '2-digit', second: '2-digit',
    }),
  };
}

const formats = { ro: createFormats('ro-RO'), en: createFormats('en-GB') };

export function useLocale() {
  const { t, i18n } = useTranslation();
  const language = i18n.language === 'en' ? 'en' : 'ro';
  function errorMessage(code: string | null | undefined, fallback: string | null) {
    return code && Object.hasOwn(ro.errors, code)
      ? t(`errors.${code as keyof typeof ro.errors}`)
      : fallback;
  }
  return { t, language, errorMessage, ...formats[language] };
}
