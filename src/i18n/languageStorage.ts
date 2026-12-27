import {
  isLanguage,
  readLanguageCookie,
  resolveLanguage,
  type Language,
} from '../../shared/i18n/language';

// Not in goooodstuff_poc_v1: this only remembers the last flag answer and choices the database missed.
export const LANGUAGE_STORAGE_KEY = 'goooodstuff_language';

interface StoredLanguageState {
  on?: boolean;
  // By User ID: a choice that could not be saved, which an older one on the profile must not replace
  unsaved?: Record<string, Language>;
}

function read(): StoredLanguageState {
  try {
    const raw = window.localStorage.getItem(LANGUAGE_STORAGE_KEY);
    const parsed: unknown = raw ? JSON.parse(raw) : null;
    return typeof parsed === 'object' && parsed ? parsed : {};
  } catch {
    return {};
  }
}

function write({ on, unsaved }: StoredLanguageState): void {
  try {
    if (on || (unsaved && Object.keys(unsaved).length > 0)) {
      window.localStorage.setItem(
        LANGUAGE_STORAGE_KEY,
        JSON.stringify({ on, unsaved }),
      );
    } else {
      window.localStorage.removeItem(LANGUAGE_STORAGE_KEY);
    }
  } catch {
    // Storage is full or blocked: the next start asks the flag again
  }
}

export function wasLanguageSettingOn(): boolean {
  return read().on === true;
}

export function rememberLanguageSettingOn(): void {
  write({ ...read(), on: true });
}

// Keeps the unsaved choices: a PostHog failure also reads as "off"
export function forgetLanguageSetting(): void {
  write({ ...read(), on: false });
}

export function unsavedLanguage(userId: string): Language | null {
  const language = read().unsaved?.[userId];
  return isLanguage(language) ? language : null;
}

export function setUnsavedLanguage(
  userId: string,
  language: Language | null,
): void {
  const state = read();
  const unsaved = { ...state.unsaved };
  if (language) unsaved[userId] = language;
  else delete unsaved[userId];
  write({ ...state, unsaved });
}

export function deviceLanguage(): Language {
  return resolveLanguage(
    readLanguageCookie(document.cookie),
    navigator.languages,
  );
}
