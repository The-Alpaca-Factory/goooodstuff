import type { ReactNode } from 'react';
import { AlertCircle } from 'lucide-react';

export function PayAlert({ children }: { children: ReactNode }) {
  return (
    <div className="flex items-start gap-2 rounded-2xl border border-destructive/25 bg-destructive/8 px-3.5 py-2.5 text-[12px] font-semibold text-destructive">
      <AlertCircle
        size={15}
        className="mt-0.5 shrink-0"
        aria-hidden="true"
      />
      <span>{children}</span>
    </div>
  );
}
