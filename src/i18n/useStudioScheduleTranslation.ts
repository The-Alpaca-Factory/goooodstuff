import { useTranslation } from 'react-i18next';
import { registerMessages } from './i18n';
import studioSchedule from '../../shared/i18n/locales/en/studioSchedule';

registerMessages(
  'studioSchedule',
  studioSchedule,
  () => import('../../shared/i18n/locales/th/studioSchedule'),
);

export const useStudioScheduleTranslation = () =>
  useTranslation(['studioSchedule', 'common']);
