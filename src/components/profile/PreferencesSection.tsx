import { useProfileTranslation } from '../../i18n/useProfileTranslation';
import { useLanguageSettingEnabled } from '../../i18n/useLanguageSettingEnabled';
import { usePush } from '../../pwa/usePush';
import { useAuthSession } from '../../store/auth';
import { LanguageSection } from './LanguageSection';
import { NotificationsSection } from './NotificationsSection';

export function PreferencesSection() {
  const { t } = useProfileTranslation();
  const showLanguage = useLanguageSettingEnabled();
  const { user } = useAuthSession();
  const { state } = usePush();
  const showNotifications = Boolean(user) && state !== 'unsupported';

  if (!showLanguage && !showNotifications) return null;

  return (
    <section aria-label={t('preferences.title')}>
      <h3 className="text-[15px] font-bold leading-[22px] text-foreground">
        {t('preferences.title')}
      </h3>
      <div className="mt-3 divide-y divide-border overflow-hidden rounded-3xl border border-border bg-card">
        {showLanguage && <LanguageSection />}
        {showNotifications && <NotificationsSection />}
      </div>
    </section>
  );
}
