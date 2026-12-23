import { useTranslation } from 'react-i18next';
import './hostText';
import { registerMessages } from './i18n';
import hostGuests from './locales/en/hostGuests';

registerMessages(
  'hostGuests',
  hostGuests,
  () => import('./locales/th/hostGuests'),
);

export const useHostGuestsTranslation = () =>
  useTranslation(['hostGuests', 'host', 'common']);
