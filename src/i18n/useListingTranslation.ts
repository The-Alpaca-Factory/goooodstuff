import { useTranslation } from 'react-i18next';
import { registerMessages } from './i18n';
import listing from './locales/en/listing';

registerMessages('listing', listing, () => import('./locales/th/listing'));

export const useListingTranslation = () =>
  useTranslation(['listing', 'common']);
