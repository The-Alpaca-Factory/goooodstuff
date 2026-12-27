import { useTranslation } from 'react-i18next';
import { registerMessages } from './i18n';
import admin from '../../shared/i18n/locales/en/admin';

registerMessages(
  'admin',
  admin,
  () => import('../../shared/i18n/locales/th/admin'),
);

export const useAdminTranslation = () => useTranslation(['admin', 'common']);
