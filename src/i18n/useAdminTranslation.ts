import { useTranslation } from 'react-i18next';
import { registerMessages } from './i18n';
import admin from './locales/en/admin';

registerMessages('admin', admin, () => import('./locales/th/admin'));

export const useAdminTranslation = () => useTranslation(['admin', 'common']);
