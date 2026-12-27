import { useTranslation } from 'react-i18next';
import './hostText';
import { registerMessages } from './i18n';
import hostStudio from '../../shared/i18n/locales/en/hostStudio';

registerMessages(
  'hostStudio',
  hostStudio,
  () => import('../../shared/i18n/locales/th/hostStudio'),
);

export const useHostStudioTranslation = () =>
  useTranslation(['hostStudio', 'host', 'common']);
