import { useTranslation } from 'react-i18next';
import { registerMessages } from './i18n';
import account from './locales/en/account';

registerMessages('account', account, () => import('./locales/th/account'));

export const useAccountTranslation = () =>
  useTranslation(['account', 'common']);
