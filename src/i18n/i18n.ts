import i18n from 'i18next';
import { initReactI18next } from 'react-i18next';
import {
  DEFAULT_LANGUAGE,
  isLanguage,
  type Language,
} from '../../shared/i18n/language';
import type { EnglishMessages } from '../../shared/i18n/locales/en';
import common from '../../shared/i18n/locales/en/common';
import menu from '../../shared/i18n/locales/en/menu';
import type { SameKeys } from '../../shared/i18n/locales/shape';

// Read before anything sets it: the Worker writes "th" here when the flag is on (ADR 0020).
export const serverLanguage =
  typeof document === 'undefined' ? '' : document.documentElement.lang;

// Longer than this and the screen renders in English, then switches when Thai arrives.
export const THAI_WAIT_MS = 1_500;

void i18n.use(initReactI18next).init({
  resources: { en: { common, menu } },
  lng: DEFAULT_LANGUAGE,
  fallbackLng: DEFAULT_LANGUAGE,
  ns: ['common', 'menu'],
  defaultNS: 'common',
  initAsync: false,
  // React escapes the text itself
  interpolation: { escapeValue: false },
  // A namespace that arrives after its screen rendered must still show
  react: { bindI18nStore: 'added' },
});

i18n.on('languageChanged', (language) => {
  if (typeof document !== 'undefined') {
    document.documentElement.lang = language;
  }
});

// For text built outside a component; a component uses useLanguage instead.
export function currentLanguage(): Language {
  return isLanguage(i18n.language) ? i18n.language : DEFAULT_LANGUAGE;
}

type Namespace = keyof EnglishMessages;

// Route namespaces that are in use, with the way to get their Thai text
const thaiRoutes = new Map<Namespace, () => Promise<object>>();

export function registerMessages<N extends Namespace>(
  namespace: N,
  english: EnglishMessages[N],
  loadThai: () => Promise<{ default: SameKeys<EnglishMessages[N]> }>,
): void {
  i18n.addResourceBundle('en', namespace, english);
  thaiRoutes.set(namespace, async () => (await loadThai()).default);
}

async function loadThaiShell(): Promise<void> {
  const { th } = await import('../../shared/i18n/locales/thai-messages');
  for (const [namespace, messages] of Object.entries(th)) {
    i18n.addResourceBundle('th', namespace, messages);
  }
}

export async function loadThai(): Promise<void> {
  // Repeats, because a route can register while an earlier one is loading
  for (;;) {
    const loads = [...thaiRoutes]
      .filter(([namespace]) => !i18n.hasResourceBundle('th', namespace))
      .map(async ([namespace, load]) => {
        i18n.addResourceBundle('th', namespace, await load());
      });
    if (!i18n.hasResourceBundle('th', 'common')) loads.push(loadThaiShell());
    if (loads.length === 0) return;
    await Promise.all(loads);
  }
}

let requested: Language = DEFAULT_LANGUAGE;

export function requestedLanguage(): Language {
  return requested;
}

// One deadline for everything that waits on a slow download, so a page does not add a second wait to the app's.
let thaiDeadline: number | null = null;

export function waitForThai(load: Promise<unknown>): Promise<void> {
  thaiDeadline ??= Date.now() + THAI_WAIT_MS;
  const left = Math.max(0, thaiDeadline - Date.now());
  return new Promise((resolve) => {
    const timer = setTimeout(resolve, left);
    const done = () => {
      clearTimeout(timer);
      thaiDeadline = null;
      resolve();
    };
    void load.then(done, done);
  });
}

// False when a later call replaced this one. Rejects when the Thai messages cannot load.
export async function changeAppLanguage(language: Language): Promise<boolean> {
  requested = language;
  if (language === 'th') await loadThai();
  if (requested !== language) return false;
  await i18n.changeLanguage(language);
  if (typeof document !== 'undefined') {
    document.documentElement.lang = language;
  }
  return true;
}

export default i18n;
