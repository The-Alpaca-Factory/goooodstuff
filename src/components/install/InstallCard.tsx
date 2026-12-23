import { useEffect } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { Download, X } from 'lucide-react';
import { isAnalyticsEnabled } from '../../services/analytics';
import { useProfileSlice } from '../../store/appStore';
import { isConsentPromptOpen } from '../../utils/analyticsConsent';
import { closeInvite, emitInstallEvent } from '../../pwa/installState';
import { useInstall } from '../../pwa/useInstall';
import { useInstallAction } from './useInstallAction';
import { useInstallTranslation } from '../../i18n/useInstallTranslation';

export function InstallCard({
  surface,
  flag,
}: {
  surface: string;
  flag: 'justBooked' | 'justOnboarded';
}) {
  const { t } = useInstallTranslation();
  const location = useLocation();
  const navigate = useNavigate();
  const { offer, showCard } = useInstall();
  const { analyticsConsent } = useProfileSlice();
  const { start, sheet } = useInstallAction(offer, surface);
  const consentOpen = isConsentPromptOpen(
    isAnalyticsEnabled(),
    analyticsConsent,
  );
  const visible = showCard && offer !== null && !consentOpen;

  useEffect(() => {
    if (!visible || !offer) return;
    emitInstallEvent({ type: 'invite_shown', offer, surface });
    // Reload and Back must not show the card again
    const { [flag]: _shown, ...rest } = (location.state ?? {}) as Record<
      string,
      unknown
    >;
    navigate(`${location.pathname}${location.search}`, {
      replace: true,
      state: rest,
    });
    // Runs once per showing; the location is read at that moment
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [visible, offer]);

  if (!visible) return sheet;

  return (
    <>
      <section
        aria-label={t('label')}
        className="mt-5 flex items-start gap-3 rounded-2xl border border-border bg-card p-4"
      >
        <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-brand/25 text-foreground">
          <Download size={18} aria-hidden="true" />
        </span>
        <div className="min-w-0 flex-1">
          <p className="text-[14px] font-bold text-foreground">
            {t('cardTitle')}
          </p>
          <p className="mt-0.5 text-[12px] text-muted-foreground">
            {t('cardBody')}
          </p>
          <button
            type="button"
            onClick={start}
            className="mt-2.5 inline-flex items-center rounded-full bg-ink px-4 py-2 text-[12px] font-bold text-ink-foreground transition active:scale-95"
          >
            {t('label')}
          </button>
        </div>
        <button
          type="button"
          onClick={() => closeInvite(surface)}
          aria-label={t('closeInvite')}
          className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-secondary text-foreground transition active:scale-95"
        >
          <X size={15} aria-hidden="true" />
        </button>
      </section>
      {sheet}
    </>
  );
}
