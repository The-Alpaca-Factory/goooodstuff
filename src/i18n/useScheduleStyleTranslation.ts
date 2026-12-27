import { useTranslation } from 'react-i18next';
import { registerMessages } from './i18n';
import scheduleStyle from '../../shared/i18n/locales/en/scheduleStyle';

registerMessages(
  'scheduleStyle',
  scheduleStyle,
  () => import('../../shared/i18n/locales/th/scheduleStyle'),
);

export const useScheduleStyleTranslation = () =>
  useTranslation(['scheduleStyle', 'common']);
