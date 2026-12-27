import { useTranslation } from 'react-i18next';
import './hostText';
import { registerMessages } from './i18n';
import hostDashboard from '../../shared/i18n/locales/en/hostDashboard';

registerMessages(
  'hostDashboard',
  hostDashboard,
  () => import('../../shared/i18n/locales/th/hostDashboard'),
);

export const useHostDashboardTranslation = () =>
  useTranslation(['hostDashboard', 'host', 'common']);
