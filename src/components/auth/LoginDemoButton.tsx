import { ChevronRight } from 'lucide-react';

interface LoginDemoButtonProps {
  onClick: () => void;
}

export function LoginDemoButton({ onClick }: LoginDemoButtonProps) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="group flex w-full items-center gap-3.5 rounded-2xl border border-border bg-secondary/60 p-3.5 text-left transition hover:border-[var(--ink)]/30 hover:bg-secondary active:scale-[0.985]"
    >
      <div className="relative flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-[var(--ink)] text-[15px] font-bold text-[var(--brand)]">
        P
        <span
          aria-hidden="true"
          className="absolute -bottom-0.5 -right-0.5 h-3.5 w-3.5 rounded-full border-2 border-card bg-[var(--brand)]"
        />
      </div>

      <div className="min-w-0 flex-1">
        <p className="text-[14.5px] font-bold leading-tight text-foreground">
          Continue as Panisara
        </p>
        <p className="mt-0.5 text-[12px] font-medium text-muted-foreground">
          Demo Explorer · 1-tap instant login
        </p>
      </div>

      <span
        aria-hidden="true"
        className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full border border-border bg-card text-foreground transition group-hover:translate-x-0.5"
      >
        <ChevronRight size={16} strokeWidth={2.3} />
      </span>
    </button>
  );
}
