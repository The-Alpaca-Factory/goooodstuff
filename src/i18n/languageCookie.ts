import { createPublicApiClient } from '../lib/notificationApi';
import {
  LANGUAGE_COOKIE,
  readLanguageCookie,
  serializeLanguageCookie,
  type Language,
} from '../../shared/i18n/language';

let latest: Language | null = null;
let writes = 0;
let renewals: Promise<void> = Promise.resolve();
let queued = false;

function apply(language: Language | null): void {
  document.cookie = language
    ? serializeLanguageCookie(language, window.location.protocol === 'https:')
    : `${LANGUAGE_COOKIE}=; Path=/; Max-Age=0`;
}

// WebKit keeps a cookie written by JavaScript for 7 days, so the Worker sends it again as Set-Cookie.
export function renewLanguageCookie(): Promise<void> {
  if (queued) return renewals;
  queued = true;
  renewals = renewals.then(async () => {
    queued = false;
    if (!readLanguageCookie(document.cookie)) return;
    const before = writes;
    try {
      await createPublicApiClient().api.language.$post();
    } catch {
      // Offline: the next start renews it
    }
    // The answer carried the value that was sent, so a choice made meanwhile is written again
    if (writes !== before) apply(latest);
  });
  return renewals;
}

// Null removes the cookie again, after a choice that could not be shown
export function recordLanguageChoice(language: Language | null): void {
  latest = language;
  writes += 1;
  apply(language);
  if (language) void renewLanguageCookie();
}
