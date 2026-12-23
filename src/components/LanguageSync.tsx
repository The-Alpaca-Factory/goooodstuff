import { useEffect, useRef } from 'react';
import { useFeatureFlagAnswer } from '../hooks/useFeatureFlag';
import { changeAppLanguage } from '../i18n/i18n';
import { isLanguage } from '../i18n/language';
import {
  deviceLanguage,
  forgetLanguageSetting,
  rememberLanguageSettingOn,
  setUnsavedLanguageUserId,
  unsavedLanguageUserId,
  writeLanguageChoice,
} from '../i18n/languageStorage';
import { useAccount, useAuthSession } from '../store/auth';

// A failed load of the Thai messages leaves the current language; the next start tries again.
const show = (language: 'en' | 'th') =>
  void changeAppLanguage(language).catch(() => undefined);

export function LanguageSync() {
  const enabled = useFeatureFlagAnswer('thai-language');
  const { user } = useAuthSession();
  const { dbProfile, saveProfileToDb } = useAccount();
  const syncedUserId = useRef<string | null>(null);
  const userId = user?.id ?? null;
  const profile = dbProfile && dbProfile.id === userId ? dbProfile : null;

  useEffect(() => {
    if (enabled === undefined) return;
    if (enabled) {
      rememberLanguageSettingOn();
      show(deviceLanguage());
    } else {
      forgetLanguageSetting();
      show('en');
    }
  }, [enabled]);

  // Once per sign-in (and app start): the profile wins, or takes the language in use.
  useEffect(() => {
    if (!userId) {
      syncedUserId.current = null;
      return;
    }
    if (!enabled || !profile || syncedUserId.current === userId) return;
    syncedUserId.current = userId;
    const saved = isLanguage(profile.language) ? profile.language : null;
    if (saved && unsavedLanguageUserId() !== userId) {
      writeLanguageChoice(saved);
      show(saved);
      return;
    }
    void saveProfileToDb({ language: deviceLanguage() }).then(({ error }) => {
      if (!error) setUnsavedLanguageUserId(null);
    });
  }, [enabled, userId, profile, saveProfileToDb]);

  return null;
}
