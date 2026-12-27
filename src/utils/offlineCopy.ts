import type { Language } from '../../shared/i18n/language';
import { formatSavedCopy } from '../../shared/utils/format';

export function formatSavedCopyLabel(
  savedAt: number,
  language: Language,
  now: number = Date.now(),
): string {
  return formatSavedCopy(savedAt, now, language);
}

// The text a browser gives a fetch that never got an answer (Chrome, Safari, Firefox)
export function isNetworkFailureMessage(message: string): boolean {
  return /failed to fetch|load failed|networkerror|network request failed|fetch failed/i.test(
    message,
  );
}
