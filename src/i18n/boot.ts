import { changeAppLanguage, serverLanguage } from './i18n';
import { deviceLanguage, wasLanguageSettingOn } from './languageStorage';

// The flag answer comes after the first render, so this trusts the Worker's page or the last answer.
// Returns a promise only when the render must wait for the Thai messages.
export function prepareLanguage(): Promise<void> | null {
  const on = serverLanguage === 'th' || wasLanguageSettingOn();
  if (!on || deviceLanguage() !== 'th') {
    document.documentElement.lang = 'en';
    return null;
  }
  return changeAppLanguage('th').catch(() => {
    document.documentElement.lang = 'en';
  });
}
