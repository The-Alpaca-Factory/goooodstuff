import 'i18next';
import type { EnglishMessages } from '../../shared/i18n/locales/en';

declare module 'i18next' {
  interface CustomTypeOptions {
    defaultNS: 'common';
    resources: EnglishMessages;
  }
}
