import { useTranslation } from 'react-i18next';
import './hostText';
import { registerMessages } from './i18n';
import hostStudio from './locales/en/hostStudio';

registerMessages(
  'hostStudio',
  hostStudio,
  () => import('./locales/th/hostStudio'),
);

export const useHostStudioTranslation = () =>
  useTranslation(['hostStudio', 'host', 'common']);
