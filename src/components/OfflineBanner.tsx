import { CheckCircle2, WifiOff } from 'lucide-react';
import { useConnectivity } from '../hooks/useConnectivity';

// Sits in the shell's column, above the page, so it pushes content down and covers no button.
export function OfflineBanner() {
  const { online, backOnline } = useConnectivity();
  return (
    <div role="status" aria-live="polite" data-testid="connectivity-banner">
      {!online && (
        <p className="flex items-center justify-center gap-2 border-b border-border bg-secondary px-4 py-2 text-center text-[12px] font-semibold leading-snug text-foreground">
          <WifiOff size={14} className="shrink-0" aria-hidden="true" />
          <span>
            You&apos;re offline. Actions that need the internet are paused.
          </span>
        </p>
      )}
      {online && backOnline && (
        <p className="flex items-center justify-center gap-2 bg-brand px-4 py-2 text-center text-[12px] font-semibold leading-snug text-brand-foreground">
          <CheckCircle2 size={14} className="shrink-0" aria-hidden="true" />
          <span>Back online</span>
        </p>
      )}
    </div>
  );
}
