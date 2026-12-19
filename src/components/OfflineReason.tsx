import { WifiOff } from 'lucide-react';

// Says why a network action is disabled. Render it next to the button, only while offline.
export function OfflineReason({
  action,
  className = 'mt-2',
}: {
  action: string;
  className?: string;
}) {
  return (
    <p
      data-testid="offline-reason"
      className={`${className} flex items-center justify-center gap-1.5 text-center text-[11px] font-semibold text-muted-foreground`}
    >
      <WifiOff size={12} className="shrink-0" aria-hidden="true" />
      <span>You&apos;re offline. Reconnect to {action}.</span>
    </p>
  );
}
