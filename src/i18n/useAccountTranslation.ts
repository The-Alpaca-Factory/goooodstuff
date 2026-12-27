import { useTranslation } from 'react-i18next';
import { registerMessages } from './i18n';
import account from '../../shared/i18n/locales/en/account';

registerMessages(
  'account',
  account,
  () => import('../../shared/i18n/locales/th/account'),
);

export const useAccountTranslation = () =>
  useTranslation(['account', 'common']);
