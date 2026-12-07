import { useNavigate } from 'react-router-dom';
import { MapPin, SearchX, Sparkles, Star } from 'lucide-react';
import { formatPrice, formatSessionBadge } from '../../data/listings';
import { CategoryIcon } from '../CategoryIcon';
import { getListingCategoryLabel } from '../../utils/category';
import type { Listing } from '../../types';
import { createListingNavState, getListingPath } from '../../utils/navigation';

interface ListingCardGridProps {
  listings: Listing[];
  selectedDate: string | null;
  matchedSlugs?: Set<string>;
  hasActiveFilters?: boolean;
  selectedSlug?: string | null;
  onShowOnMap?: (slug: string) => void;
  onResetFilters: () => void;
}

function getSessionLabelForDate(
  listing: Listing,
  selectedDate: string | null
): string {
  if (!selectedDate) return listing.nextSlotLabel;
  const times = listing.slots[selectedDate];
  if (!times || times.length === 0) return listing.nextSlotLabel;
  return formatSessionBadge(selectedDate, times[0]);
}

function getRemainingSeatsLabel(
  listing: Listing,
  selectedDate: string | null
): string | null {
  if (listing.sessions && listing.sessions.length > 0) {
    const matchingSessions = selectedDate
      ? listing.sessions.filter((s) => s.dateIso === selectedDate)
      : listing.sessions;
    const target =
      matchingSessions.find((s) => s.status === 'open' && s.remainingSeats > 0) ??
      matchingSessions[0];
    if (!target) return null;
    if (target.status === 'full' || target.remainingSeats <= 0) {
      return 'Sold out';
    }
    return `${target.remainingSeats} ${
      target.remainingSeats === 1 ? 'seat' : 'seats'
    } left`;
  }
  if (typeof listing.remainingSeats === 'number') {
    if (listing.remainingSeats <= 0) return 'Sold out';
    return `${listing.remainingSeats} ${
      listing.remainingSeats === 1 ? 'seat' : 'seats'
    } left`;
  }
  return null;
}

export function ListingCardGrid({
  listings,
  selectedDate,
  matchedSlugs,
  hasActiveFilters = true,
  selectedSlug = null,
  onShowOnMap,
  onResetFilters,
}: ListingCardGridProps) {
  const navigate = useNavigate();

  if (listings.length === 0) {
    return (
      <div className="flex flex-col items-center justify-center rounded-3xl bg-secondary/70 px-6 py-12 text-center">
        <div className="flex h-12 w-12 items-center justify-center rounded-full bg-white text-muted-foreground shadow-xs">
          {hasActiveFilters ? (
            <SearchX size={22} strokeWidth={1.9} />
          ) : (
            <Sparkles size={22} strokeWidth={1.9} />
          )}
        </div>
        <h3 className="gs-title mt-3.5 text-2xl text-foreground">
          {hasActiveFilters ? 'No listings found' : 'No published listings yet'}
        </h3>
        <p className="mt-1 max-w-[250px] text-xs leading-relaxed text-muted-foreground">
          {hasActiveFilters
            ? 'Try clearing a filter, picking another date, or broadening your search.'
            : 'Verified Bangkok hosts are preparing upcoming sessions. Check back soon!'}
        </p>
        {hasActiveFilters && (
          <button
            type="button"
            onClick={onResetFilters}
            className="mt-4 rounded-full bg-[var(--ink)] px-5 py-2.5 text-xs font-bold uppercase tracking-[0.08em] text-[var(--ink-foreground)] transition hover:opacity-90 active:scale-95"
          >
            Reset filters
          </button>
        )}
      </div>
    );
  }

  return (
    <div className="grid grid-cols-2 gap-3.5">
      {listings.map((listing) => {
        const sessionTimeLabel = getSessionLabelForDate(listing, selectedDate);
        const seatsLabel = getRemainingSeatsLabel(listing, selectedDate);
        const heroImage = listing.images[0];
        const listingUrl = getListingPath(listing.slug);

        return (
          <article
            key={listing.slug}
            data-listing-slug={listing.slug}
            onClick={() =>
              navigate(listingUrl, {
                state: createListingNavState('/discover'),
              })
            }
            onKeyDown={(e) => {
              if (e.key === 'Enter' || e.key === ' ') {
                e.preventDefault();
                navigate(listingUrl, {
                  state: createListingNavState('/discover'),
                });
              }
            }}
            role="button"
            tabIndex={0}
            aria-label={`${listing.title} in ${listing.neighborhood}, ${formatPrice(listing.price)}`}
            className={`group flex cursor-pointer flex-col overflow-hidden rounded-[24px] bg-secondary/75 transition-all duration-200 hover:bg-secondary active:scale-[0.985] ${
              listing.slug === selectedSlug ? 'ring-2 ring-[var(--brand)]' : ''
            }`}
          >
            <div className="relative aspect-[4/3] w-full overflow-hidden rounded-[22px] bg-slate-200">
              {heroImage?.url && (
                <img
                  src={heroImage.url}
                  alt={heroImage.alt}
                  loading="lazy"
                  width={1200}
                  height={900}
                  className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-[1.03]"
                />
              )}
              <span
                className="absolute left-2.5 top-2.5 flex h-8 w-8 items-center justify-center rounded-full bg-white/95 text-foreground shadow-xs"
                title={getListingCategoryLabel(listing)}
              >
                <CategoryIcon
                  category={listing.category}
                  size={15}
                  strokeWidth={2}
                />
              </span>
              {onShowOnMap && (
                <button
                  type="button"
                  aria-label={`Show ${listing.title} on the map`}
                  onClick={(e) => {
                    e.stopPropagation();
                    onShowOnMap(listing.slug);
                  }}
                  onKeyDown={(e) => e.stopPropagation()}
                  className="absolute bottom-2.5 right-2.5 flex h-8 w-8 items-center justify-center rounded-full bg-white/95 text-foreground shadow-xs transition active:scale-95"
                >
                  <MapPin size={15} strokeWidth={2} aria-hidden="true" />
                </button>
              )}
              {matchedSlugs?.has(listing.slug) && (
                <span className="absolute right-2.5 top-2.5 inline-flex items-center gap-1 rounded-full bg-[var(--ink)]/85 px-2 py-0.5 text-[10px] font-bold tracking-wide text-white shadow-xs backdrop-blur-xs">
                  <span
                    className="h-1.5 w-1.5 rounded-full bg-[var(--brand)]"
                    aria-hidden="true"
                  />
                  For you
                </span>
              )}
            </div>

            <div className="flex flex-1 flex-col justify-between px-3 pb-3 pt-2.5">
              <div>
                <h3 className="gs-title line-clamp-2 text-[18px] text-foreground">
                  {listing.title}
                </h3>
                <p className="mt-0.5 truncate text-[11.5px] font-medium text-muted-foreground">
                  {listing.neighborhood} · {sessionTimeLabel}
                </p>
                {seatsLabel && (
                  <p
                    className={`mt-0.5 truncate text-[11px] font-semibold ${
                      seatsLabel === 'Sold out'
                        ? 'text-destructive'
                        : 'text-foreground/75'
                    }`}
                  >
                    {seatsLabel}
                  </p>
                )}
              </div>

              <div className="mt-2.5 flex items-center justify-between gap-1">
                <span className="text-[13.5px] font-bold text-foreground">
                  {formatPrice(listing.price)}
                </span>

                <span className="inline-flex items-center gap-0.5 text-[11.5px] font-medium text-slate-600">
                  <Star
                    size={11}
                    className="fill-slate-500 text-slate-500"
                    aria-hidden="true"
                  />
                  {listing.rating > 0 ? listing.rating.toFixed(1) : 'New'}
                </span>
              </div>
            </div>
          </article>
        );
      })}
    </div>
  );
}
