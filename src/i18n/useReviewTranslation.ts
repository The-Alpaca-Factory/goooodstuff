import { useTranslation } from 'react-i18next';
import { registerMessages } from './i18n';
import review from '../../shared/i18n/locales/en/review';

registerMessages(
  'review',
  review,
  () => import('../../shared/i18n/locales/th/review'),
);

export const useReviewTranslation = () => useTranslation(['review', 'common']);
