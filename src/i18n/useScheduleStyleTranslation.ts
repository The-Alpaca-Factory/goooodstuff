import { useTranslation } from 'react-i18next';
import { registerMessages } from './i18n';
import scheduleStyle from './locales/en/scheduleStyle';

registerMessages(
  'scheduleStyle',
  scheduleStyle,
  () => import('./locales/th/scheduleStyle'),
);

export const useScheduleStyleTranslation = () =>
  useTranslation(['scheduleStyle', 'common']);
