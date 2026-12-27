import { useTranslation } from 'react-i18next';
import { registerMessages } from './i18n';
import discover from '../../shared/i18n/locales/en/discover';

registerMessages(
  'discover',
  discover,
  () => import('../../shared/i18n/locales/th/discover'),
);

export const useDiscoverTranslation = () =>
  useTranslation(['discover', 'common']);
