import type { Language } from '../../shared/i18n/language';
import { setUnsavedLanguage, unsavedLanguage } from './languageStorage';

type Save = (patch: { language: Language }) => Promise<{
  error: string | null;
}>;

let queue: Promise<unknown> = Promise.resolve();

// One save at a time, each sending the newest choice, so the profile cannot end on an older one.
// `detected` is for a profile with no language; a choice of this User always comes before it.
export function saveLanguage(
  userId: string,
  save: Save,
  detected?: Language,
): Promise<string | null> {
  const run = queue.then(async () => {
    const chosen = unsavedLanguage(userId);
    const language = chosen ?? detected;
    if (!language) return null;
    const { error } = await save({ language });
    // A newer choice made during the save stays marked for its own save
    if (!error && chosen && unsavedLanguage(userId) === chosen) {
      setUnsavedLanguage(userId, null);
    }
    return error;
  });
  queue = run.catch(() => undefined);
  return run;
}
