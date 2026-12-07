import { Link } from 'react-router-dom';
import type { ListingNavState } from '../../utils/navigation';

interface FreeListingNoticeProps {
  reviewUrl: string;
  navState: ListingNavState;
}

export function FreeListingNotice({
  reviewUrl,
  navState,
}: FreeListingNoticeProps) {
  return (
    <div className="rounded-2xl border border-border bg-card p-4 text-center">
      <p className="text-[13px] font-bold text-foreground">
        This is a free (฿0) listing
      </p>
      <p className="mt-1 text-[12px] text-muted-foreground">
        No PromptPay transfer is needed — confirm directly on the review
        step.
      </p>
      <Link
        to={reviewUrl}
        state={navState}
        className="gs-btn mt-3 w-full bg-brand px-4 text-brand-foreground"
      >
        GO TO FREE CONFIRMATION
      </Link>
    </div>
  );
}
