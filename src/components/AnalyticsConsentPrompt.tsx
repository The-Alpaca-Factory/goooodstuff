import { BarChart3 } from 'lucide-react';
import { useLocation } from 'react-router-dom';
import { isAnalyticsEnabled } from '../services/analytics';
import { isConsentPromptOpen } from '../utils/analyticsConsent';
import { useAppActions, useProfileSlice } from '../store/appStore';
import { useTranslation } from 'react-i18next';

export function AnalyticsConsentPrompt() {
  const { t } = useTranslation('common');
  const { analyticsConsent } = useProfileSlice();
  const { setAnalyticsChoice } = useAppActions();
  const { pathname } = useLocation();

  // `/` is the Gustav screen, who shows alone; Discover asks right after
  if (
    pathname === '/' ||
    !isConsentPromptOpen(isAnalyticsEnabled(), analyticsConsent)
  ) {
    return null;
  }

  return (
    <section
      aria-label={t('consent.label')}
      className="absolute inset-x-3 bottom-[max(0.75rem,calc(env(safe-area-inset-bottom)+0.5rem))] z-40 rounded-2xl border border-border bg-card p-4 shadow-lg"
    >
      <div className="flex items-start gap-3">
        <BarChart3
          size={18}
          className="mt-0.5 shrink-0 text-muted-foreground"
          aria-hidden="true"
        />
        <p className="text-[13px] leading-snug text-foreground">
          {t('consent.body')}
        </p>
      </div>
      <div className="mt-3 flex gap-2">
        <button
          type="button"
          onClick={() => setAnalyticsChoice(false)}
          className="flex-1 rounded-2xl border border-border bg-secondary/50 px-4 py-2.5 text-[13px] font-semibold text-foreground transition hover:bg-secondary active:scale-[0.99]"
        >
          {t('consent.decline')}
        </button>
        <button
          type="button"
          onClick={() => setAnalyticsChoice(true)}
          className="gs-btn flex-1 bg-[var(--brand)] text-[var(--brand-foreground)] shadow-sm hover:opacity-95"
        >
          {t('consent.accept')}
        </button>
      </div>
    </section>
  );
}
