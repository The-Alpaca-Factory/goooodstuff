import { RefreshCw, WifiOff } from 'lucide-react';

interface OfflineScreenProps {
  onRetry: () => void;
  what?: string;
}

// Shown in place of a page that has no data to show and cannot load it.
export function OfflineScreen({
  onRetry,
  what = 'this page',
}: OfflineScreenProps) {
  return (
    <div
      data-testid="offline-screen"
      className="flex flex-1 flex-col items-center justify-center px-8 py-12 text-center"
    >
      <div className="flex h-14 w-14 items-center justify-center rounded-full bg-secondary text-foreground">
        <WifiOff size={22} aria-hidden="true" />
      </div>
      <h2 className="gs-title mt-4 text-2xl text-foreground">
        You&apos;re offline
      </h2>
      <p className="mt-1 max-w-[260px] text-[13px] leading-relaxed text-muted-foreground">
        Connect to the internet to load {what}.
      </p>
      <button
        type="button"
        onClick={onRetry}
        className="mt-5 inline-flex items-center gap-1.5 rounded-full bg-ink px-5 py-2.5 text-xs font-bold uppercase tracking-[0.08em] text-ink-foreground transition hover:opacity-90 active:scale-95"
      >
        <RefreshCw size={13} aria-hidden="true" />
        Try again
      </button>
    </div>
  );
}
