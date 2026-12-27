import { useTranslation } from 'react-i18next';
import { registerMessages } from './i18n';
import feedback from '../../shared/i18n/locales/en/feedback';

registerMessages(
  'feedback',
  feedback,
  () => import('../../shared/i18n/locales/th/feedback'),
);

export const useFeedbackTranslation = () =>
  useTranslation(['feedback', 'common']);
