import {
  readLanguageCookie,
  resolveLanguage,
  serializeLanguageCookie,
  type Language,
} from './language';

// Not in goooodstuff_poc_v1: this only remembers the last flag answer and a choice the database missed.
export const LANGUAGE_STORAGE_KEY = 'goooodstuff_language';

interface StoredLanguageState {
  // User whose choice could not be saved to the profile; it must not be replaced by the older one there
  unsavedUserId?: string;
}

function read(): StoredLanguageState | null {
  try {
    const raw = window.localStorage.getItem(LANGUAGE_STORAGE_KEY);
    const parsed: unknown = raw ? JSON.parse(raw) : null;
    return typeof parsed === 'object' ? parsed : null;
  } catch {
    return null;
  }
}

function write(state: StoredLanguageState | null): void {
  try {
    if (state) {
      window.localStorage.setItem(LANGUAGE_STORAGE_KEY, JSON.stringify(state));
    } else {
      window.localStorage.removeItem(LANGUAGE_STORAGE_KEY);
    }
  } catch {
    // Storage is full or blocked: the next start asks the flag again
  }
}

export function wasLanguageSettingOn(): boolean {
  return read() !== null;
}

export function rememberLanguageSettingOn(): void {
  if (!read()) write({});
}

export function forgetLanguageSetting(): void {
  write(null);
}

export function unsavedLanguageUserId(): string | null {
  return read()?.unsavedUserId ?? null;
}

export function setUnsavedLanguageUserId(userId: string | null): void {
  write(userId ? { unsavedUserId: userId } : {});
}

export function writeLanguageChoice(language: Language): void {
  document.cookie = serializeLanguageCookie(
    language,
    window.location.protocol === 'https:',
  );
}

export function deviceLanguage(): Language {
  return resolveLanguage(
    readLanguageCookie(document.cookie),
    navigator.languages,
  );
}
