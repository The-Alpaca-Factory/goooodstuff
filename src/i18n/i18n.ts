import i18n from 'i18next';
import { initReactI18next } from 'react-i18next';
import { DEFAULT_LANGUAGE, type Language } from './language';
import { en } from './locales/en';

// Read before anything sets it: the Worker writes "th" here when the flag is on (ADR 0020).
export const serverLanguage =
  typeof document === 'undefined' ? '' : document.documentElement.lang;

void i18n.use(initReactI18next).init({
  resources: { en },
  lng: DEFAULT_LANGUAGE,
  fallbackLng: DEFAULT_LANGUAGE,
  ns: Object.keys(en),
  defaultNS: 'common',
  initAsync: false,
  // React escapes the text itself
  interpolation: { escapeValue: false },
});

i18n.on('languageChanged', (language) => {
  if (typeof document !== 'undefined') {
    document.documentElement.lang = language;
  }
});

async function loadThai(): Promise<void> {
  if (i18n.hasResourceBundle('th', 'common')) return;
  const { th } = await import('./locales/thai-messages');
  for (const [namespace, messages] of Object.entries(th)) {
    i18n.addResourceBundle('th', namespace, messages);
  }
}

let requested: Language = DEFAULT_LANGUAGE;

// Rejects when the Thai messages cannot load. The latest call wins over an earlier one that is still loading.
export async function changeAppLanguage(language: Language): Promise<void> {
  requested = language;
  if (language === 'th') await loadThai();
  if (requested !== language) return;
  await i18n.changeLanguage(language);
  if (typeof document !== 'undefined') {
    document.documentElement.lang = language;
  }
}

export default i18n;
