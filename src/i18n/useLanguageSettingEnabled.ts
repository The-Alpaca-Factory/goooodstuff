import { useFeatureFlagAnswer } from '../hooks/useFeatureFlag';
import { wasLanguageSettingOn } from './languageStorage';

// Until the flag answers (or offline) the last answer holds, so a Thai reader sees no English first.
export function useLanguageSettingEnabled(): boolean {
  return useFeatureFlagAnswer('thai-language') ?? wasLanguageSettingOn();
}
