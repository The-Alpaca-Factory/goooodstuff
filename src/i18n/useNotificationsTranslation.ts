import { useTranslation } from 'react-i18next';
import { registerMessages } from './i18n';
import notifications from '../../shared/i18n/locales/en/notifications';

registerMessages(
  'notifications',
  notifications,
  () => import('../../shared/i18n/locales/th/notifications'),
);

export const useNotificationsTranslation = () =>
  useTranslation(['notifications', 'common']);
