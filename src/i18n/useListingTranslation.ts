import { useTranslation } from 'react-i18next';
import { registerMessages } from './i18n';
import listing from '../../shared/i18n/locales/en/listing';

registerMessages(
  'listing',
  listing,
  () => import('../../shared/i18n/locales/th/listing'),
);

export const useListingTranslation = () =>
  useTranslation(['listing', 'common']);
