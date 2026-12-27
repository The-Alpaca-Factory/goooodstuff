import { useProfileTranslation } from '../../i18n/useProfileTranslation';
import { LANGUAGES, type Language } from '../../../shared/i18n/language';
import { useLanguageChoice } from '../../i18n/useLanguageChoice';
import { useLanguageSettingEnabled } from '../../i18n/useLanguageSettingEnabled';

// Each language is named in itself, so a reader of either one can find theirs.
const NAMES: Record<Language, string> = { en: 'English', th: 'ไทย' };

function LanguageSwitch() {
  const { t } = useProfileTranslation();
  const { language, choose } = useLanguageChoice();

  return (
    <section
      aria-label={t('language.title')}
      className="flex items-center justify-between gap-4"
    >
      <h3 className="text-[15px] font-bold text-foreground">
        {t('language.title')}
      </h3>
      <div className="flex rounded-full border border-border bg-secondary/60 p-1">
        {LANGUAGES.map((option) => (
          <button
            key={option}
            type="button"
            lang={option}
            aria-pressed={language === option}
            onClick={() => void choose(option)}
            className={`h-9 min-w-20 rounded-full px-4 text-[13px] font-bold transition active:scale-95 ${
              language === option
                ? 'bg-ink text-ink-foreground shadow-xs'
                : 'text-foreground hover:bg-secondary'
            }`}
          >
            {NAMES[option]}
          </button>
        ))}
      </div>
    </section>
  );
}

export function LanguageSection() {
  return useLanguageSettingEnabled() ? <LanguageSwitch /> : null;
}
