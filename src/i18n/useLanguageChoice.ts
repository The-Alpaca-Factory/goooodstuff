import { useTranslation } from 'react-i18next';
import { useAccount, useAuthSession } from '../store/auth';
import { useToastActions } from '../store/toast';
import i18n, { changeAppLanguage } from './i18n';
import { isLanguage, type Language } from './language';
import {
  rememberLanguageSettingOn,
  setUnsavedLanguageUserId,
  writeLanguageChoice,
} from './languageStorage';

export function useLanguageChoice() {
  const { i18n: instance } = useTranslation();
  const { user } = useAuthSession();
  const { saveProfileToDb } = useAccount();
  const { showToast } = useToastActions();
  const language: Language = isLanguage(instance.language)
    ? instance.language
    : 'en';

  const choose = async (next: Language) => {
    try {
      await changeAppLanguage(next);
    } catch {
      showToast(i18n.t('profile:language.loadFailed'));
      return;
    }
    rememberLanguageSettingOn();
    writeLanguageChoice(next);
    if (!user) return;
    // Marked until saved, so an older language on the profile never replaces this choice
    setUnsavedLanguageUserId(user.id);
    const { error } = await saveProfileToDb({ language: next });
    if (error) showToast(i18n.t('profile:language.saveFailed'));
    else setUnsavedLanguageUserId(null);
  };

  return { language, choose };
}
