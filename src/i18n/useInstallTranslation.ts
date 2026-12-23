import { useTranslation } from 'react-i18next';
import { registerMessages } from './i18n';
import install from './locales/en/install';

registerMessages('install', install, () => import('./locales/th/install'));

export const useInstallTranslation = () =>
  useTranslation(['install', 'common']);
