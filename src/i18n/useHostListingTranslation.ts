import { useTranslation } from 'react-i18next';
import './hostText';
import { registerMessages } from './i18n';
import hostListing from '../../shared/i18n/locales/en/hostListing';

registerMessages(
  'hostListing',
  hostListing,
  () => import('../../shared/i18n/locales/th/hostListing'),
);

export const useHostListingTranslation = () =>
  useTranslation(['hostListing', 'host', 'common']);
