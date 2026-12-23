import { useTranslation } from 'react-i18next';
import { currentLanguage } from './i18n';
import type { Language } from './language';

// A component that formats a date or price calls this, so it renders again when the language changes.
export function useLanguage(): Language {
  useTranslation();
  return currentLanguage();
}
