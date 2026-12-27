import type { ReactNode } from 'react';
import { useDiscoverTranslation } from '../../i18n/useDiscoverTranslation';
import { useCategoryLabel } from '../../i18n/useLabels';
import { Calendar, Menu, Search, SlidersHorizontal, X } from 'lucide-react';
import { CategoryIcon } from '../CategoryIcon';
import { ListingCardGrid } from './ListingCardGrid';
import { ListingGridSkeleton } from './ListingGridSkeleton';
import { ListingsLoadError } from './ListingsLoadError';
import { SortDropdown } from './SortDropdown';
import { useOnline } from '../../hooks/useConnectivity';
import type {
  Listing,
  ListingCategory,
  SortOption,
} from '../../../shared/types';

export interface DiscoverScreenProps {
  listings: Listing[];
  listingCount: number;
  listingsLoading: boolean;
  listingsError: string | null;
  search: string;
  selectedDate: string | null;
  dateOpen: boolean;
  // null shows the default heading
  dateHeading: string | null;
  activeFilterCount: number;
  categories: ListingCategory[];
  selectedCategories: ListingCategory[];
  // null shows "All listings"
  categorySummary: string | null;
  showForYouContext: boolean;
  firstName: string;
  sortBy: SortOption;
  matchedSlugs?: Set<string>;
  hasActiveFilters: boolean;
  onOpenMenu: () => void;
  headerAction?: ReactNode;
  onOpenFilters: () => void;
  onSearchChange: (value: string) => void;
  onToggleDate: () => void;
  onToggleCategory: (category: ListingCategory) => void;
  onClearCategories: () => void;
  onSortChange: (next: SortOption) => void;
  onResetFilters: () => void;
  onRetry: () => void;
  dateStrip?: ReactNode;
  // Under the list, so the last cards scroll above it
  bottomBar?: ReactNode;
  overlays?: ReactNode;
}

// Pure view: the Worker renders it for the first screen (#252), so it must not touch the store, router state or window.
export function DiscoverScreen({
  listings,
  listingCount,
  listingsLoading,
  listingsError,
  search,
  selectedDate,
  dateOpen,
  dateHeading,
  activeFilterCount,
  categories,
  selectedCategories,
  categorySummary,
  showForYouContext,
  firstName,
  sortBy,
  matchedSlugs,
  hasActiveFilters,
  onOpenMenu,
  headerAction,
  onOpenFilters,
  onSearchChange,
  onToggleDate,
  onToggleCategory,
  onClearCategories,
  onSortChange,
  onResetFilters,
  onRetry,
  dateStrip,
  bottomBar,
  overlays,
}: DiscoverScreenProps) {
  const allCategoriesActive = selectedCategories.length === 0;
  const online = useOnline();
  const { t } = useDiscoverTranslation();
  const categoryLabel = useCategoryLabel();

  return (
    <div className="relative flex flex-1 flex-col overflow-hidden bg-background">
      <header className="flex shrink-0 items-center justify-between px-4 pb-2.5 pt-3.5">
        <button
          type="button"
          onClick={onOpenMenu}
          aria-label={t('common:openMenu')}
          className="flex h-10 w-10 items-center justify-center rounded-full text-foreground transition hover:bg-secondary active:scale-95"
        >
          <Menu size={22} strokeWidth={2} />
        </button>

        <h1 className="gs-title text-[27px] text-foreground">{t('title')}</h1>

        <div className="flex items-center gap-2">
          {headerAction}
          <button
            type="button"
            onClick={onOpenFilters}
            aria-label={
              activeFilterCount > 0
                ? t('openFiltersActive', { count: activeFilterCount })
                : t('openFilters')
            }
            className={`relative flex h-10 w-10 items-center justify-center rounded-full border transition active:scale-95 ${
              activeFilterCount > 0
                ? 'border-[var(--ink)] bg-[var(--ink)] text-white shadow-xs'
                : 'border-border bg-background text-foreground hover:bg-secondary'
            }`}
          >
            <SlidersHorizontal size={17} strokeWidth={2} />
            {activeFilterCount > 0 && (
              <span className="absolute -right-1 -top-1 flex h-5 min-w-5 items-center justify-center rounded-full bg-[var(--brand)] px-1 text-[10px] font-extrabold text-[var(--brand-foreground)] shadow-sm">
                {activeFilterCount}
              </span>
            )}
          </button>
        </div>
      </header>

      <div className="flex shrink-0 items-center gap-2.5 px-4 pb-3">
        <div className="relative flex-1">
          <Search
            size={17}
            strokeWidth={2}
            className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-muted-foreground"
            aria-hidden="true"
          />
          <input
            type="text"
            id="discover-search"
            name="search"
            value={search}
            onChange={(e) => onSearchChange(e.target.value)}
            placeholder={t('searchPlaceholder')}
            aria-label={t('searchLabel')}
            className="h-11 w-full rounded-full border border-border bg-white pl-10 pr-9 text-sm text-foreground placeholder:text-muted-foreground transition focus:border-ink/40 focus:outline-none focus:ring-2 focus:ring-[var(--brand)]/35 disabled:cursor-not-allowed disabled:bg-secondary disabled:text-muted-foreground"
          />
          {search.length > 0 && (
            <button
              type="button"
              onClick={() => onSearchChange('')}
              aria-label={t('clearSearch')}
              className="absolute right-2.5 top-1/2 flex h-6 w-6 -translate-y-1/2 items-center justify-center rounded-full bg-secondary text-muted-foreground transition hover:bg-border hover:text-foreground"
            >
              <X size={13} strokeWidth={2.4} />
            </button>
          )}
        </div>

        <button
          type="button"
          onClick={onToggleDate}
          aria-label={t('chooseDate')}
          aria-expanded={dateOpen}
          className={`relative flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl border transition active:scale-95 ${
            selectedDate
              ? 'border-[var(--ink)] bg-[var(--ink)] text-[var(--brand)] shadow-xs'
              : dateOpen
                ? 'border-ink/40 bg-secondary text-foreground'
                : 'border-border bg-background text-foreground hover:bg-secondary/70'
          }`}
        >
          <Calendar size={18} strokeWidth={1.9} />
          {selectedDate && (
            <span
              className="absolute right-1.5 top-1.5 h-2 w-2 rounded-full bg-[var(--brand)]"
              aria-hidden="true"
            />
          )}
        </button>
      </div>

      {dateStrip}

      <div
        role="region"
        aria-label={t('filterByCategory')}
        className="shrink-0 border-b border-border/60 pb-3"
      >
        <div className="no-scrollbar flex items-center gap-2 overflow-x-auto px-4">
          <button
            type="button"
            onClick={onClearCategories}
            aria-pressed={allCategoriesActive}
            className={`h-9 shrink-0 rounded-full border px-4 text-xs font-bold transition active:scale-95 ${
              allCategoriesActive
                ? 'border-[var(--ink)] bg-[var(--ink)] text-[var(--ink-foreground)] shadow-xs'
                : 'border-border bg-white text-foreground hover:border-[var(--ink)]/40'
            }`}
          >
            {t('allCategories')}
          </button>

          {categories.map((category) => {
            const active = selectedCategories.includes(category);
            return (
              <button
                key={category}
                type="button"
                onClick={() => onToggleCategory(category)}
                aria-pressed={active}
                className={`inline-flex h-9 shrink-0 items-center gap-1.5 rounded-full border px-3.5 text-xs font-semibold transition active:scale-95 ${
                  active
                    ? 'border-[var(--ink)] bg-[var(--ink)] text-[var(--ink-foreground)] shadow-xs'
                    : 'border-border bg-white text-foreground hover:border-[var(--ink)]/40'
                }`}
              >
                <CategoryIcon
                  category={category}
                  size={14}
                  strokeWidth={2}
                  className={
                    active ? 'text-[var(--brand)]' : 'text-muted-foreground'
                  }
                />
                <span>{categoryLabel(category)}</span>
              </button>
            );
          })}
        </div>
      </div>

      <main className="flex-1 overflow-y-auto px-4 pb-8 pt-3.5">
        <div className="mb-3.5 flex items-end justify-between gap-3">
          <div className="min-w-0">
            <h2 className="gs-title text-[22px] leading-tight text-foreground">
              {dateHeading ?? t('anyDate')}
            </h2>
            <p className="mt-0.5 truncate text-xs font-medium text-muted-foreground">
              {listingsLoading
                ? t('loadingLive')
                : `${categorySummary ?? t('allListings')} · ${t(
                    'listingCount',
                    {
                      count: listingCount,
                    },
                  )}`}
            </p>
            {showForYouContext && !listingsLoading && (
              <p className="mt-0.5 flex items-center gap-1.5 text-[11.5px] font-semibold text-foreground/80">
                <span
                  className="h-1.5 w-1.5 shrink-0 rounded-full bg-[var(--brand)]"
                  aria-hidden="true"
                />
                <span className="truncate">
                  {firstName
                    ? t('pickedFor', { name: firstName })
                    : t('pickedForYou')}
                </span>
              </p>
            )}
          </div>

          <div className="shrink-0">
            <SortDropdown
              value={sortBy}
              onChange={onSortChange}
              align="right"
            />
          </div>
        </div>

        {listingsLoading ? (
          <ListingGridSkeleton />
        ) : listingsError && !(!online && listings.length > 0) ? (
          <ListingsLoadError message={listingsError} onRetry={onRetry} />
        ) : (
          <ListingCardGrid
            listings={listings}
            selectedDate={selectedDate}
            matchedSlugs={matchedSlugs}
            hasActiveFilters={hasActiveFilters}
            onResetFilters={onResetFilters}
          />
        )}
      </main>

      {bottomBar}
      {overlays}
    </div>
  );
}
