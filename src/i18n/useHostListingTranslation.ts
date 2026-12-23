import { useTranslation } from 'react-i18next';
import './hostText';
import { registerMessages } from './i18n';
import hostListing from './locales/en/hostListing';

registerMessages(
  'hostListing',
  hostListing,
  () => import('./locales/th/hostListing'),
);

export const useHostListingTranslation = () =>
  useTranslation(['hostListing', 'host', 'common']);
