import { useAccount, useAuthSession } from '../store/auth';
import { useToastActions } from '../store/toast';
import i18n, { changeAppLanguage } from './i18n';
import {
  isLanguage,
  readLanguageCookie,
  type Language,
} from '../../shared/i18n/language';
import { recordLanguageChoice } from './languageCookie';
import {
  rememberLanguageSettingOn,
  setUnsavedLanguage,
  unsavedLanguage,
} from './languageStorage';
import { saveLanguage } from './saveLanguage';
import { useProfileTranslation } from './useProfileTranslation';

let latestTap = 0;

export function useLanguageChoice() {
  const { i18n: instance } = useProfileTranslation();
  const { user, offlineUserId } = useAuthSession();
  const { saveProfileToDb } = useAccount();
  const { showToast } = useToastActions();
  const language: Language = isLanguage(instance.language)
    ? instance.language
    : 'en';

  const choose = async (next: Language) => {
    const tap = ++latestTap;
    // An offline start has no `user` yet, but the choice is still that User's
    const userId = user?.id ?? offlineUserId;
    const cookieBefore = readLanguageCookie(document.cookie);
    const unsavedBefore = userId ? unsavedLanguage(userId) : null;
    // Recorded before the Thai text loads, so nothing that runs meanwhile brings back the older choice
    rememberLanguageSettingOn();
    recordLanguageChoice(next);
    if (userId) setUnsavedLanguage(userId, next);

    let shown: boolean;
    try {
      shown = await changeAppLanguage(next);
    } catch {
      if (tap !== latestTap) return;
      recordLanguageChoice(cookieBefore);
      if (userId) setUnsavedLanguage(userId, unsavedBefore);
      showToast(i18n.t('profile:language.loadFailed'));
      return;
    }
    if (!shown || tap !== latestTap || !user) return;
    const error = await saveLanguage(user.id, saveProfileToDb);
    if (error) showToast(i18n.t('profile:language.saveFailed'));
  };

  return { language, choose };
}
