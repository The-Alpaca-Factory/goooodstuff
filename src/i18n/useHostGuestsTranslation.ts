import { useTranslation } from 'react-i18next';
import './hostText';
import { registerMessages } from './i18n';
import hostGuests from '../../shared/i18n/locales/en/hostGuests';

registerMessages(
  'hostGuests',
  hostGuests,
  () => import('../../shared/i18n/locales/th/hostGuests'),
);

export const useHostGuestsTranslation = () =>
  useTranslation(['hostGuests', 'host', 'common']);
