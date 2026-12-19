import { useEffect } from 'react';
import { Download, X } from 'lucide-react';
import { isAnalyticsEnabled } from '../../services/analytics';
import { useProfileSlice } from '../../store/appStore';
import { closeInvite, emitInstallEvent } from '../../pwa/installState';
import { useInstall } from '../../pwa/useInstall';
import { useInstallAction } from './useInstallAction';

export function InstallCard({ surface }: { surface: string }) {
  const { offer, showCard } = useInstall();
  const { analyticsConsent } = useProfileSlice();
  const { start, sheet } = useInstallAction(offer);
  const consentOpen = isAnalyticsEnabled() && !analyticsConsent;
  const visible = showCard && offer !== null && !consentOpen;

  useEffect(() => {
    if (visible && offer)
      emitInstallEvent({ type: 'invite_shown', offer, surface });
  }, [visible, offer, surface]);

  if (!visible) return sheet;

  return (
    <>
      <section
        aria-label="Install app"
        className="mt-5 flex items-start gap-3 rounded-2xl border border-border bg-card p-4"
      >
        <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-brand/25 text-foreground">
          <Download size={18} aria-hidden="true" />
        </span>
        <div className="min-w-0 flex-1">
          <p className="text-[14px] font-bold text-foreground">
            Keep Goooodstuff on your home screen
          </p>
          <p className="mt-0.5 text-[12px] text-muted-foreground">
            Open it in one tap, with no browser bar.
          </p>
          <button
            type="button"
            onClick={start}
            className="mt-2.5 inline-flex items-center rounded-full bg-ink px-4 py-2 text-[12px] font-bold text-ink-foreground transition active:scale-95"
          >
            Install app
          </button>
        </div>
        <button
          type="button"
          onClick={() => closeInvite(surface)}
          aria-label="Close install invite"
          className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-secondary text-foreground transition active:scale-95"
        >
          <X size={15} aria-hidden="true" />
        </button>
      </section>
      {sheet}
    </>
  );
}
