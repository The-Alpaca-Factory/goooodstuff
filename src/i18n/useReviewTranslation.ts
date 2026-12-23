import { useTranslation } from 'react-i18next';
import { registerMessages } from './i18n';
import review from './locales/en/review';

registerMessages('review', review, () => import('./locales/th/review'));

export const useReviewTranslation = () => useTranslation(['review', 'common']);
