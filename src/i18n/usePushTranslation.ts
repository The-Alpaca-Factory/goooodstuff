import { useTranslation } from 'react-i18next';
import { registerMessages } from './i18n';
import push from './locales/en/push';

registerMessages('push', push, () => import('./locales/th/push'));

export const usePushTranslation = () => useTranslation(['push', 'common']);
