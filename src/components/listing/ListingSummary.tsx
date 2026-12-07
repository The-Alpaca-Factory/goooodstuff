import { Clock, MapPin, Star, Users } from 'lucide-react';
import { formatPrice } from '../../data/listings';
import type { Listing } from '../../types';

interface ListingSummaryProps {
  listing: Listing;
  displayedRating: number;
  displayedReviewCount: number;
}

export function ListingSummary({
  listing,
  displayedRating,
  displayedReviewCount,
}: ListingSummaryProps) {
  return (
    <>
      <div className="flex items-start justify-between gap-4">
        <div className="min-w-0 flex-1">
          <h1 className="gs-title text-[30px] leading-[1.06] text-foreground">
            {listing.title}
          </h1>
          <div className="mt-2 flex flex-wrap items-center gap-x-2 gap-y-1 text-[13px] font-medium text-muted-foreground">
            <span className="inline-flex items-center gap-1 font-bold text-foreground">
              <Star
                size={14}
                className="fill-star text-star"
                aria-hidden="true"
              />
              {displayedRating > 0 && displayedReviewCount > 0
                ? displayedRating.toFixed(1)
                : 'New'}
            </span>
            <span aria-hidden="true">·</span>
            <span>{listing.neighborhood}</span>
            <span aria-hidden="true">·</span>
            <span>{listing.durationLabel}</span>
            <span aria-hidden="true">·</span>
            <span>{listing.level ?? 'All levels'}</span>
          </div>
        </div>

        <div className="shrink-0 text-right">
          <p className="text-[22px] font-bold leading-tight text-foreground">
            {formatPrice(listing.price)}
          </p>
          <p className="text-xs font-medium text-muted-foreground">
            per person
          </p>
        </div>
      </div>

      <p className="text-[15px] leading-relaxed text-foreground/85">
        {listing.tagline}
      </p>

      <div className="grid grid-cols-3 gap-2.5">
        <div className="rounded-2xl bg-secondary px-3 py-3">
          <div className="flex items-center gap-1 text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">
            <MapPin size={12} aria-hidden="true" />
            <span>Meet at</span>
          </div>
          <p className="mt-1.5 line-clamp-2 text-[13px] font-semibold leading-snug text-foreground">
            {listing.meetingPoint}
          </p>
        </div>

        <div className="rounded-2xl bg-secondary px-3 py-3">
          <div className="flex items-center gap-1 text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">
            <Clock size={12} aria-hidden="true" />
            <span>Duration</span>
          </div>
          <p className="mt-1.5 text-[13px] font-semibold leading-snug text-foreground">
            {listing.durationLabel}
          </p>
          <p className="mt-0.5 text-[11px] text-muted-foreground">
            {listing.timeOfDay}
          </p>
        </div>

        <div className="rounded-2xl bg-secondary px-3 py-3">
          <div className="flex items-center gap-1 text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">
            <Users size={12} aria-hidden="true" />
            <span>Group</span>
          </div>
          <p className="mt-1.5 text-[13px] font-semibold leading-snug text-foreground">
            {listing.groupSizeLabel}
          </p>
          <p className="mt-0.5 text-[11px] text-muted-foreground">
            Small group
          </p>
        </div>
      </div>
    </>
  );
}
