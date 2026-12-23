import { useTranslation } from 'react-i18next';
import { registerMessages } from './i18n';
import discover from './locales/en/discover';

registerMessages('discover', discover, () => import('./locales/th/discover'));

export const useDiscoverTranslation = () =>
  useTranslation(['discover', 'common']);
