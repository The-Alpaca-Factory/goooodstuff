import { useTranslation } from 'react-i18next';
import './hostText';
import { registerMessages } from './i18n';
import hostDashboard from './locales/en/hostDashboard';

registerMessages(
  'hostDashboard',
  hostDashboard,
  () => import('./locales/th/hostDashboard'),
);

export const useHostDashboardTranslation = () =>
  useTranslation(['hostDashboard', 'host', 'common']);
