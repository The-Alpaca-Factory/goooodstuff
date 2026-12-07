import type { ReactNode } from 'react';
import { Lock } from 'lucide-react';

interface SignInNoticeProps {
  title: string;
  description: ReactNode;
  children?: ReactNode;
}

export function SignInNotice({
  title,
  description,
  children,
}: SignInNoticeProps) {
  return (
    <div className="flex items-start gap-3 rounded-2xl border border-border bg-card px-4 py-3.5 shadow-2xs">
      <div className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-secondary text-foreground">
        <Lock size={15} aria-hidden="true" />
      </div>
      <div className="min-w-0 flex-1">
        <p className="text-[13.5px] font-bold text-foreground">{title}</p>
        <p className="mt-0.5 text-[12.5px] leading-snug text-muted-foreground">
          {description}
        </p>
        {children}
      </div>
    </div>
  );
}
