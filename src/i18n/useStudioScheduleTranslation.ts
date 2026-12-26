import { useTranslation } from 'react-i18next';
import { registerMessages } from './i18n';
import studioSchedule from './locales/en/studioSchedule';

registerMessages(
  'studioSchedule',
  studioSchedule,
  () => import('./locales/th/studioSchedule'),
);

export const useStudioScheduleTranslation = () =>
  useTranslation(['studioSchedule', 'common']);
