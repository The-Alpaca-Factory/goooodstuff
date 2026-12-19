import { useState } from 'react';
import { disablePush, enablePush, pushClient } from '../../pwa/pushClient';
import { useAuthSession } from '../../store/auth';
import { usePush } from '../../pwa/usePush';
import { emitInstallEvent } from '../../pwa/installState';
import { InstallSheet } from '../install/InstallSheet';

const SURFACE = 'profile';

export function NotificationsSection() {
  const { user } = useAuthSession();
  const { state } = usePush();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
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
          setError('Could not turn notifications off. Try again.');
        }
      } else {
        const result = await enablePush(SURFACE, user.id);
        if (!result.ok && result.reason === 'failed') {
          setError('Could not turn notifications on. Try again.');
        }
      }
    } finally {
      setBusy(false);
    }
  };

  return (
    <section aria-label="Notifications" className="border-t border-border pt-5">
      <div className="flex items-center justify-between gap-4">
        <div className="min-w-0">
          <h3 className="text-[15px] font-bold text-foreground">
            Notifications
          </h3>
          <p className="mt-0.5 text-xs font-medium text-muted-foreground">
            {state === 'needs-install'
              ? 'On iPhone, add Goooodstuff to your home screen first. Then you can turn on notifications.'
              : state === 'blocked'
                ? 'Notifications are blocked for this app.'
                : 'Get a message on this phone when a booking changes.'}
          </p>
        </div>
        {(state === 'off' || state === 'on') && (
          <button
            type="button"
            role="switch"
            aria-checked={on}
            aria-label="Notifications on this device"
            disabled={busy}
            onClick={toggle}
            className={`relative h-6 w-11 shrink-0 rounded-full transition disabled:opacity-60 ${
              on ? 'bg-brand' : 'bg-border'
            }`}
          >
            <span
              className={`absolute left-0.5 top-0.5 h-5 w-5 rounded-full bg-white shadow transition-transform ${
                on ? 'translate-x-5' : 'translate-x-0'
              }`}
            />
          </button>
        )}
      </div>
      {state === 'blocked' && (
        <p className="mt-2 text-xs text-muted-foreground">
          To allow them, open your phone settings, find this app or browser, and
          turn on notifications. Then come back here.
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
          className="mt-3 inline-flex items-center rounded-full bg-ink px-4 py-2 text-[12px] font-bold text-ink-foreground transition active:scale-95"
        >
          Show me how
        </button>
      )}
      {error && (
        <p role="alert" className="mt-2 text-xs font-medium text-destructive">
          {error}
        </p>
      )}
      {guideOpen && (
        <InstallSheet kind="ios" onClose={() => setGuideOpen(false)} />
      )}
    </section>
  );
}
