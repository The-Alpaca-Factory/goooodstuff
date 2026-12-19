import { ArrowLeft, Plus } from 'lucide-react';

interface GuestsPageHeaderProps {
  title: string;
  onBack: () => void;
  backLabel?: string;
  onAddWalkIn: () => void;
}

export function GuestsPageHeader({
  title,
  onBack,
  backLabel = 'Back to Host Studio',
  onAddWalkIn,
}: GuestsPageHeaderProps) {
  return (
    <header className="flex shrink-0 items-center justify-between gap-2 px-5 pb-3 pt-5">
      <button
        type="button"
        onClick={onBack}
        aria-label={backLabel}
        className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full border border-border bg-card text-foreground transition hover:bg-secondary active:scale-95"
      >
        <ArrowLeft size={18} />
      </button>

      <div className="min-w-0 flex-1 text-center">
        <h1 className="gs-title text-[26px] leading-none text-foreground">
          Guest List
        </h1>
        <p className="mt-1 truncate text-[12px] font-medium text-muted-foreground">
          {title}
        </p>
      </div>

      <button
        type="button"
        onClick={onAddWalkIn}
        aria-label="Add walk-in guest"
        className="inline-flex h-10 shrink-0 items-center justify-center gap-1 rounded-full bg-brand px-3.5 text-[13px] font-bold text-brand-foreground shadow-2xs transition hover:brightness-[0.97] active:scale-95"
      >
        <Plus size={15} strokeWidth={2.5} aria-hidden="true" />
        <span>Add</span>
      </button>
    </header>
  );
}
