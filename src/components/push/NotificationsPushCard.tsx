import { useEffect, useState } from 'react';
import { Bell } from 'lucide-react';
import { isAnalyticsEnabled } from '../../services/analytics';
import { useProfileSlice } from '../../store/appStore';
import { useAuthSession } from '../../store/auth';
import { isConsentPromptOpen } from '../../utils/analyticsConsent';
import { emitInstallEvent } from '../../pwa/installState';
import { usePush } from '../../pwa/usePush';
import { enablePush, getPageCardKind, pushClient } from '../../pwa/pushClient';
import { usePushTranslation } from '../../i18n/usePushTranslation';
import { InstallSheet } from '../install/InstallSheet';

const SURFACE = 'notifications';
const BUTTON_CLASS =
  'mt-2.5 inline-flex items-center rounded-full bg-ink px-4 py-2 text-[12px] font-bold text-ink-foreground transition active:scale-95 disabled:opacity-60';

export function NotificationsPushCard() {
  const { t } = usePushTranslation();
  const { user } = useAuthSession();
  const { state } = usePush();
  const { analyticsConsent } = useProfileSlice();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(false);
  const [guideOpen, setGuideOpen] = useState(false);
  const kind = user
    ? getPageCardKind(
        state,
        isConsentPromptOpen(isAnalyticsEnabled(), analyticsConsent),
      )
    : null;

  useEffect(() => {
    if (kind === 'offer') {
      pushClient.emit({ type: 'card_shown', surface: SURFACE });
    }
  }, [kind]);

  if (!user || !kind) return null;

  const turnOn = async () => {
    if (busy) return;
    setBusy(true);
    setError(false);
    try {
      const result = await enablePush(SURFACE, user.id);
      if (!result.ok && result.reason === 'failed') setError(true);
    } finally {
      setBusy(false);
    }
  };

  const openGuide = () => {
    emitInstallEvent({ type: 'guide_opened', offer: 'ios' });
    pushClient.emit({ type: 'guide_opened' });
    setGuideOpen(true);
  };

  const text = {
    offer: t('page.text'),
    install: t('page.installText'),
    blocked: t('page.blockedText'),
  }[kind];

  return (
    <>
      <section
        aria-label={t('common:notifications')}
        className="mb-4 flex items-start gap-3 rounded-2xl border border-border bg-card p-4"
      >
        <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-brand/25 text-foreground">
          <Bell size={18} aria-hidden="true" />
        </span>
        <div className="min-w-0 flex-1">
          <p className="text-[14px] font-bold text-foreground">
            {kind === 'blocked' ? t('page.blockedTitle') : t('page.title')}
          </p>
          <p className="mt-0.5 text-[12px] text-muted-foreground">{text}</p>
          {kind === 'offer' && (
            <button
              type="button"
              onClick={turnOn}
              disabled={busy}
              className={BUTTON_CLASS}
            >
              {t('turnOn')}
            </button>
          )}
          {kind === 'install' && (
            <button type="button" onClick={openGuide} className={BUTTON_CLASS}>
              {t('page.showMeHow')}
            </button>
          )}
          {kind === 'offer' && error && (
            <p role="alert" className="mt-2 text-[12px] text-destructive">
              {t('page.failed')}
            </p>
          )}
        </div>
      </section>
      {guideOpen && (
        <InstallSheet kind="ios" onClose={() => setGuideOpen(false)} />
      )}
    </>
  );
}
