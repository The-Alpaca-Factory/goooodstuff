import { useTranslation } from 'react-i18next';
import { registerMessages } from './i18n';
import profile from './locales/en/profile';

// Importing the hook brings the text with it, so a component cannot render without its messages.
registerMessages('profile', profile, () => import('./locales/th/profile'));

export const useProfileTranslation = () =>
  useTranslation(['profile', 'common']);
