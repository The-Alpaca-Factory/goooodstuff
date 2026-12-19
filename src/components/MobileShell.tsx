import type { ReactNode } from 'react';
import { useStandaloneKeyboard } from '../hooks/useStandaloneKeyboard';

interface MobileShellProps {
  children: ReactNode;
}

// The shell owns the safe-area insets, so pages and their headers and footers do not repeat them.
export function MobileShell({ children }: MobileShellProps) {
  useStandaloneKeyboard();
  return (
    <div className="min-h-[var(--app-height,100dvh)] w-full bg-neutral-100/90 sm:flex sm:items-center sm:justify-center">
      <div className="relative mx-auto flex h-[var(--app-height,100dvh)] w-full max-w-md flex-col overflow-hidden bg-background pt-[env(safe-area-inset-top)] pr-[env(safe-area-inset-right)] pb-[env(safe-area-inset-bottom)] pl-[env(safe-area-inset-left)] text-foreground sm:border-x sm:border-border sm:shadow-[0_24px_64px_-24px_rgba(15,23,42,0.18)]">
        {children}
      </div>
    </div>
  );
}
