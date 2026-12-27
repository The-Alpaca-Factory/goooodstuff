import { Globe } from 'lucide-react';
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
      className="flex items-center justify-between gap-3 px-4 py-3.5"
    >
      <div className="flex min-w-0 items-center gap-3">
        <span className="flex size-9 shrink-0 items-center justify-center rounded-full bg-secondary text-foreground">
          <Globe size={17} strokeWidth={2} aria-hidden="true" />
        </span>
        <h4 className="truncate text-[14px] font-bold leading-5 text-foreground">
          {t('language.title')}
        </h4>
      </div>

      <div className="flex shrink-0 gap-0.5 rounded-full border border-border bg-secondary p-1">
        {LANGUAGES.map((option) => (
          <button
            key={option}
            type="button"
            lang={option}
            aria-pressed={language === option}
            onClick={() => void choose(option)}
            className={`h-10 min-w-20 rounded-full px-4 text-[13px] font-bold leading-[18px] transition active:scale-95 ${
              language === option
                ? 'bg-ink text-ink-foreground shadow-2xs'
                : 'text-foreground hover:bg-card/60'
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
