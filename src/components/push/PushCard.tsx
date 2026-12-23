import { useEffect, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { Bell, X } from 'lucide-react';
import { isAnalyticsEnabled } from '../../services/analytics';
import { useProfileSlice } from '../../store/appStore';
import { useAuthSession } from '../../store/auth';
import { isConsentPromptOpen } from '../../utils/analyticsConsent';
import { useInstall } from '../../pwa/useInstall';
import { usePush } from '../../pwa/usePush';
import {
  closePushCard,
  enablePush,
  pushClient,
  shouldShowPushCard,
} from '../../pwa/pushClient';
import { usePushTranslation } from '../../i18n/usePushTranslation';

export function PushCard({
  surface,
  flag,
  copy,
}: {
  surface: string;
  flag: 'justBooked' | 'justOnboarded';
  copy: { title: string; text: string };
}) {
  const { t } = usePushTranslation();
  const location = useLocation();
  const navigate = useNavigate();
  const { user } = useAuthSession();
  const { state, closedUntil } = usePush();
  const install = useInstall();
  const { analyticsConsent } = useProfileSlice();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(false);
  const visible =
    Boolean(user) &&
    shouldShowPushCard({
      state,
      closedUntil,
      now: Date.now(),
      installCardVisible: install.showCard && install.offer !== null,
      consentPromptOpen: isConsentPromptOpen(
        isAnalyticsEnabled(),
        analyticsConsent,
      ),
    });

  useEffect(() => {
    if (!visible) return;
    pushClient.emit({ type: 'card_shown', surface });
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
  }, [visible]);

  if (!visible) return null;

  const turnOn = async () => {
    if (busy) return;
    setBusy(true);
    setError(false);
    try {
      const result = await enablePush(surface, user!.id);
      if (!result.ok && result.reason === 'failed') setError(true);
    } finally {
      setBusy(false);
    }
  };

  return (
    <section
      aria-label={t('common:notifications')}
      className="mt-5 flex items-start gap-3 rounded-2xl border border-border bg-card p-4"
    >
      <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-brand/25 text-foreground">
        <Bell size={18} aria-hidden="true" />
      </span>
      <div className="min-w-0 flex-1">
        <p className="text-[14px] font-bold text-foreground">{copy.title}</p>
        <p className="mt-0.5 text-[12px] text-muted-foreground">{copy.text}</p>
        <button
          type="button"
          onClick={turnOn}
          disabled={busy}
          className="mt-2.5 inline-flex items-center rounded-full bg-ink px-4 py-2 text-[12px] font-bold text-ink-foreground transition active:scale-95 disabled:opacity-60"
        >
          {t('turnOn')}
        </button>
        {error && (
          <p role="alert" className="mt-2 text-[12px] text-destructive">
            {t('failed')}
          </p>
        )}
      </div>
      <button
        type="button"
        onClick={() => closePushCard(surface)}
        aria-label={t('closeInvite')}
        className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-secondary text-foreground transition active:scale-95"
      >
        <X size={15} aria-hidden="true" />
      </button>
    </section>
  );
}
