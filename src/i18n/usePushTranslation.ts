import { useTranslation } from 'react-i18next';
import { registerMessages } from './i18n';
import push from '../../shared/i18n/locales/en/push';

registerMessages(
  'push',
  push,
  () => import('../../shared/i18n/locales/th/push'),
);

export const usePushTranslation = () => useTranslation(['push', 'common']);
