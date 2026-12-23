import { useTranslation } from 'react-i18next';
import { registerMessages } from './i18n';
import feedback from './locales/en/feedback';

registerMessages('feedback', feedback, () => import('./locales/th/feedback'));

export const useFeedbackTranslation = () =>
  useTranslation(['feedback', 'common']);
