import { useTranslation } from 'react-i18next';
import { registerMessages } from './i18n';
import install from '../../shared/i18n/locales/en/install';

registerMessages(
  'install',
  install,
  () => import('../../shared/i18n/locales/th/install'),
);

export const useInstallTranslation = () =>
  useTranslation(['install', 'common']);
