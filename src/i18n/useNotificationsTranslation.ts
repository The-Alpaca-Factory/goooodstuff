import { useTranslation } from 'react-i18next';
import { registerMessages } from './i18n';
import notifications from './locales/en/notifications';

registerMessages(
  'notifications',
  notifications,
  () => import('./locales/th/notifications'),
);

export const useNotificationsTranslation = () =>
  useTranslation(['notifications', 'common']);
