import { Bell } from 'lucide-react';
import { useProfileTranslation } from '../../i18n/useProfileTranslation';
import { useState } from 'react';
import { disablePush, enablePush, pushClient } from '../../pwa/pushClient';
import { useAuthSession } from '../../store/auth';
import { usePush } from '../../pwa/usePush';
import { emitInstallEvent } from '../../pwa/installState';
import { InstallSheet } from '../install/InstallSheet';

const SURFACE = 'profile';

export function NotificationsSection() {
  const { t } = useProfileTranslation();
  const { user } = useAuthSession();
  const { state } = usePush();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<'turnOffFailed' | 'turnOnFailed' | null>(
    null,
  );
  const [guideOpen, setGuideOpen] = useState(false);

  if (state === 'unsupported' || !user) return null;
  const on = state === 'on';

  const toggle = async () => {
    if (busy) return;
    setBusy(true);
    setError(null);
    try {
      if (on) {
        if (!(await disablePush())) {
          setError('turnOffFailed');
        }
      } else {
        const result = await enablePush(SURFACE, user.id);
        if (!result.ok && result.reason === 'failed') {
          setError('turnOnFailed');
        }
      }
    } finally {
      setBusy(false);
    }
  };

  return (
    <section aria-label={t('notifications.title')} className="p-4">
      <div className="flex items-center gap-3">
        <span className="flex size-9 shrink-0 items-center justify-center rounded-full bg-secondary text-foreground">
          <Bell size={17} strokeWidth={2} aria-hidden="true" />
        </span>
        <div className="min-w-0 flex-1">
          <h4 className="text-[14px] font-bold leading-5 text-foreground">
            {t('notifications.title')}
          </h4>
          <p className="mt-0.5 text-[12px] font-medium leading-4 text-muted-foreground">
            {state === 'needs-install'
              ? t('notifications.needsInstall')
              : state === 'blocked'
                ? t('notifications.blocked')
                : t('notifications.shortDescription')}
          </p>
        </div>
        {(state === 'off' || state === 'on') && (
          <button
            type="button"
            role="switch"
            aria-checked={on}
            aria-label={t('notifications.toggle')}
            disabled={busy}
            onClick={toggle}
            className={`relative h-6 w-11 shrink-0 rounded-full transition disabled:opacity-60 ${
              on ? 'bg-brand' : 'bg-border'
            }`}
          >
            <span
              className={`absolute left-0.5 top-0.5 h-5 w-5 rounded-full bg-card shadow transition-transform ${
                on ? 'translate-x-5' : 'translate-x-0'
              }`}
            />
          </button>
        )}
      </div>
      {state === 'blocked' && (
        <p className="mt-2 pl-12 text-xs text-muted-foreground">
          {t('notifications.blockedHelp')}
        </p>
      )}
      {state === 'needs-install' && (
        <button
          type="button"
          onClick={() => {
            emitInstallEvent({ type: 'guide_opened', offer: 'ios' });
            pushClient.emit({ type: 'guide_opened' });
            setGuideOpen(true);
          }}
          className="mt-3 ml-12 inline-flex items-center rounded-full bg-ink px-4 py-2 text-[12px] font-bold text-ink-foreground transition active:scale-95"
        >
          {t('notifications.showMeHow')}
        </button>
      )}
      {error && (
        <p
          role="alert"
          className="mt-2 pl-12 text-xs font-medium text-destructive"
        >
          {t(`notifications.${error}`)}
        </p>
      )}
      {guideOpen && (
        <InstallSheet kind="ios" onClose={() => setGuideOpen(false)} />
      )}
    </section>
  );
}
