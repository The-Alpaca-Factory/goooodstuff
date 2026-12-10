import { ArrowLeft } from 'lucide-react';
import type { ListingStatus } from '../../types';

interface ListingFormHeaderProps {
  isEditMode: boolean;
  listingStatus: ListingStatus | undefined;
  onBack: () => void;
}

export function ListingFormHeader({
  isEditMode,
  listingStatus,
  onBack,
}: ListingFormHeaderProps) {
  return (
    <header className="flex shrink-0 items-center justify-between border-b border-border/70 bg-background px-5 pb-3 pt-5">
      <button
        type="button"
        onClick={onBack}
        aria-label="Back to Host Studio"
        className="flex h-10 w-10 items-center justify-center rounded-full border border-border bg-card text-foreground transition hover:bg-secondary active:scale-95"
      >
        <ArrowLeft size={18} />
      </button>

      <h1 className="gs-title text-[26px] text-foreground">
        {isEditMode ? 'Edit Workshop' : 'New Workshop'}
      </h1>

      <span
        className={`rounded-full px-2.5 py-1 text-[11px] font-bold ${
          isEditMode
            ? listingStatus === 'paused'
              ? 'bg-slate-100 text-slate-600'
              : 'bg-brand/20 text-brand-foreground'
            : 'bg-secondary text-muted-foreground'
        }`}
      >
        {isEditMode
          ? listingStatus === 'paused'
            ? 'Paused'
            : 'Live'
          : 'Draft'}
      </span>
    </header>
  );
}
