import { useProfileTranslation } from '../../i18n/useProfileTranslation';
import { isAnalyticsEnabled } from '../../services/analytics';
import { hasAnalyticsConsent } from '../../utils/analyticsConsent';
import type { AnalyticsConsent } from '../../../shared/types';

interface AnalyticsSectionProps {
  consent: AnalyticsConsent | null;
  onChange: (accepted: boolean) => void;
}

export function AnalyticsSection({ consent, onChange }: AnalyticsSectionProps) {
  const { t } = useProfileTranslation();
  if (!isAnalyticsEnabled()) return null;
  const accepted = hasAnalyticsConsent(consent);

  return (
    <section
      aria-label={t('analytics.title')}
      className="border-t border-border pt-5"
    >
      <div className="flex items-center justify-between gap-4">
        <div className="min-w-0">
          <h3 className="text-[15px] font-bold text-foreground">
            {t('analytics.title')}
          </h3>
          <p className="mt-0.5 text-xs font-medium text-muted-foreground">
            {t('analytics.description')}
          </p>
        </div>
        <button
          type="button"
          role="switch"
          aria-checked={accepted}
          aria-label={t('analytics.toggle')}
          onClick={() => onChange(!accepted)}
          className={`relative h-6 w-11 shrink-0 rounded-full transition ${
            accepted ? 'bg-brand' : 'bg-border'
          }`}
        >
          <span
            className={`absolute left-0.5 top-0.5 h-5 w-5 rounded-full bg-white shadow transition-transform ${
              accepted ? 'translate-x-5' : 'translate-x-0'
            }`}
          />
        </button>
      </div>
    </section>
  );
}
