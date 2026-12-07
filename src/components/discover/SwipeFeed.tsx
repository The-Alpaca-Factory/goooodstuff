import { useLayoutEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { ArrowUp, Heart, Share2, SearchX } from 'lucide-react';
import { formatPrice } from '../../data/listings';
import { useAppStore } from '../../store/appStore';
import { copyTextToClipboard } from '../../utils/browserActions';
import { getListingCategoryLabel } from '../../utils/category';
import { getSessionLabelForDate } from '../../utils/listingSessionLabel';
import {
  buildDiscoverOrigin,
  createListingNavState,
  getListingPath,
} from '../../utils/navigation';
import {
  buildListingShareUrl,
  indexOfSlug,
  slideIndexFromScroll,
} from '../../utils/swipeFeed';
import { CategoryIcon } from '../CategoryIcon';
import type { Listing } from '../../types';

interface SwipeFeedProps {
  listings: Listing[];
  startSlug: string | null;
  selectedDate: string | null;
  onCurrentChange: (slug: string) => void;
  onResetFilters: () => void;
}

export function SwipeFeed({
  listings,
  startSlug,
  selectedDate,
  onCurrentChange,
  onResetFilters,
}: SwipeFeedProps) {
  const navigate = useNavigate();
  const { isSaved, toggleSave, showToast } = useAppStore();
  const scrollRef = useRef<HTMLDivElement>(null);
  // The parent remounts the feed when the list changes, so the start is read once.
  const startIndex = useRef(
    indexOfSlug(
      listings.map((l) => l.slug),
      startSlug
    )
  );
  const [index, setIndex] = useState(startIndex.current);

  useLayoutEffect(() => {
    const el = scrollRef.current;
    if (el) el.scrollTop = startIndex.current * el.clientHeight;
  }, []);

  if (listings.length === 0) {
    return (
      <div className="flex h-full flex-col items-center justify-center px-6 text-center">
        <div className="flex h-12 w-12 items-center justify-center rounded-full bg-secondary text-muted-foreground">
          <SearchX size={22} strokeWidth={1.9} aria-hidden="true" />
        </div>
        <h2 className="gs-title mt-3.5 text-2xl text-foreground">
          Nothing to swipe
        </h2>
        <p className="mt-1 max-w-[250px] text-xs leading-relaxed text-muted-foreground">
          Try changing the date, area, or activity type.
        </p>
        <button
          type="button"
          onClick={onResetFilters}
          className="mt-4 rounded-full bg-[var(--ink)] px-5 py-2.5 text-xs font-bold uppercase tracking-[0.08em] text-[var(--ink-foreground)] transition hover:opacity-90 active:scale-95"
        >
          Clear filters
        </button>
      </div>
    );
  }

  const handleScroll = () => {
    const el = scrollRef.current;
    if (!el) return;
    const next = slideIndexFromScroll(el.scrollTop, el.clientHeight, listings.length);
    if (next === index) return;
    setIndex(next);
    onCurrentChange(listings[next].slug);
  };

  const handleShare = async (listing: Listing) => {
    const url = buildListingShareUrl(
      window.location.origin,
      import.meta.env.BASE_URL,
      listing.slug
    );
    try {
      if (navigator.share) {
        await navigator.share({ title: listing.title, url });
      } else {
        const copied = await copyTextToClipboard(url);
        showToast(copied ? 'Link copied' : 'Could not share this activity');
      }
    } catch (error) {
      // Dismissing the share sheet is not a failure.
      if (error instanceof DOMException && error.name === 'AbortError') return;
      showToast('Could not share this activity');
    }
  };

  const open = (slug: string) =>
    navigate(getListingPath(slug), {
      state: createListingNavState(buildDiscoverOrigin('swipe', slug)),
    });

  return (
    <div className="relative h-full p-3">
      <div
        ref={scrollRef}
        onScroll={handleScroll}
        className="no-scrollbar h-full snap-y snap-mandatory overflow-y-auto overscroll-contain rounded-[1.5rem] bg-[var(--ink)]"
      >
        {listings.map((listing, i) => {
          const heroImage = listing.images[0];
          const saved = isSaved(listing.slug);
          return (
            <article
              key={listing.slug}
              aria-label={`${listing.title}, ${i + 1} of ${listings.length}`}
              className="relative h-full snap-start snap-always overflow-hidden"
            >
              {heroImage?.url && (
                <img
                  src={heroImage.url}
                  alt={heroImage.alt}
                  loading={Math.abs(i - index) <= 1 ? 'eager' : 'lazy'}
                  className="absolute inset-0 h-full w-full object-cover"
                />
              )}
              <div
                className="absolute inset-0 bg-gradient-to-t from-black/80 via-black/10 to-black/30"
                aria-hidden="true"
              />
              <button
                type="button"
                onClick={() => open(listing.slug)}
                aria-label={`Open ${listing.title}`}
                className="absolute inset-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[var(--brand)]"
              />
              <div className="pointer-events-none absolute inset-x-0 bottom-0 flex items-end gap-3 p-5 pb-14 text-white">
                <div className="min-w-0 flex-1">
                  <span className="inline-flex items-center gap-1.5 rounded-full bg-white/20 px-2.5 py-1 text-[11px] font-bold backdrop-blur-xs">
                    <CategoryIcon
                      category={listing.category}
                      size={13}
                      strokeWidth={2}
                    />
                    {getListingCategoryLabel(listing)}
                  </span>
                  <h2 className="gs-title mt-2 line-clamp-2 text-[26px] leading-tight">
                    {listing.title}
                  </h2>
                  <p className="mt-1 text-sm font-semibold">
                    {formatPrice(listing.price)}
                  </p>
                  <p className="mt-0.5 truncate text-xs font-medium text-white/80">
                    {listing.neighborhood} ·{' '}
                    {getSessionLabelForDate(listing, selectedDate)}
                  </p>
                </div>
                <div className="pointer-events-auto flex shrink-0 flex-col gap-2.5">
                  <button
                    type="button"
                    onClick={() => {
                      const added = toggleSave(listing.slug);
                      showToast(added ? 'Saved' : 'Removed from saved');
                    }}
                    aria-label={saved ? `Unsave ${listing.title}` : `Save ${listing.title}`}
                    aria-pressed={saved}
                    className="flex h-11 w-11 items-center justify-center rounded-full bg-white/95 text-foreground shadow-xs transition active:scale-95"
                  >
                    <Heart
                      size={19}
                      strokeWidth={2}
                      className={saved ? 'fill-[var(--brand)] text-[var(--brand)]' : ''}
                      aria-hidden="true"
                    />
                  </button>
                  <button
                    type="button"
                    onClick={() => void handleShare(listing)}
                    aria-label={`Share ${listing.title}`}
                    className="flex h-11 w-11 items-center justify-center rounded-full bg-white/95 text-foreground shadow-xs transition active:scale-95"
                  >
                    <Share2 size={18} strokeWidth={2} aria-hidden="true" />
                  </button>
                </div>
              </div>
              {i < listings.length - 1 && (
                <div
                  className="gs-swipe-hint pointer-events-none absolute inset-x-0 bottom-4 flex items-center justify-center gap-1 text-xs font-bold text-white"
                  data-testid="swipe-hint"
                >
                  <ArrowUp size={14} strokeWidth={2.4} aria-hidden="true" />
                  Swipe up
                </div>
              )}
            </article>
          );
        })}
      </div>
      <div
        className="pointer-events-none absolute right-6 top-6 rounded-full bg-black/55 px-2.5 py-1 text-[11px] font-bold text-white backdrop-blur-xs"
        aria-live="polite"
      >
        {index + 1} / {listings.length}
      </div>
    </div>
  );
}
