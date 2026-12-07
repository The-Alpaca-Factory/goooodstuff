import { useCallback, useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import {
  Calendar,
  LayoutList,
  Map as MapIcon,
  Menu,
  Search,
  SlidersHorizontal,
  X,
} from 'lucide-react';
import { ALL_CATEGORIES, formatDateShort } from '../data/listings';
import { useAppStore } from '../store/appStore';
import { useAuth } from '../store/auth';
import { isUserSignedIn } from '../utils/authStatus';
import { getPersonalizationScore } from '../utils/personalization';
import { CategoryIcon } from '../components/CategoryIcon';
import { NavDrawer } from '../components/NavDrawer';
import { ListingCardGrid } from '../components/discover/ListingCardGrid';
import { ListingGridSkeleton } from '../components/discover/ListingGridSkeleton';
import { ListingsLoadError } from '../components/discover/ListingsLoadError';
import { DiscoverMap } from '../components/discover/DiscoverMap';
import { SwipeFeed } from '../components/discover/SwipeFeed';
import { ResultsSheet } from '../components/discover/ResultsSheet';
import { DateStrip } from '../components/discover/DateStrip';
import {
  FiltersSheet,
} from '../components/discover/FiltersSheet';
import { EMPTY_SHEET_FILTERS } from '../utils/discoverFilters';
import { type SheetFilters } from '../utils/discoverFilters';
import {
  countActiveFilters,
  filterDiscoverListings,
  sortDiscoverListings,
  summarizeCategories,
} from '../utils/discoverListingQuery';
import { SortDropdown } from '../components/discover/SortDropdown';
import { buildDiscoverOrigin, isValidSlug } from '../utils/navigation';
import { parseDiscoverView, type DiscoverView } from '../utils/swipeFeed';
import type { SheetSnap } from '../utils/resultsSheetSnap';
import type { ListingCategory, SortOption } from '../types';

export function DiscoverPage() {
  const {
    allListings,
    listingsLoading,
    listingsError,
    refreshPublicListings,
    profile,
  } = useAppStore();

  const { isSupabaseConfigured, user } = useAuth();
  const signedIn = isUserSignedIn({
    isSupabaseConfigured,
    hasSupabaseUser: Boolean(user),
    isLocalAuthenticated: Boolean(profile.isAuthenticated),
  });

  const hasPersonalizationPrefs =
    signedIn &&
    (profile.interests.length > 0 ||
      (profile.customCategories?.length ?? 0) > 0 ||
      profile.savedAreas.length > 0);

  const hasOtherCategoryListings = useMemo(
    () => allListings.some((listing) => listing.category === 'Other'),
    [allListings]
  );

  const discoverCategories = useMemo<ListingCategory[]>(
    () =>
      hasOtherCategoryListings ? [...ALL_CATEGORIES, 'Other'] : ALL_CATEGORIES,
    [hasOtherCategoryListings]
  );

  const [searchParams, setSearchParams] = useSearchParams();
  const view = parseDiscoverView(searchParams.get('view'));
  const [pickedSlug, setPickedSlugState] = useState<string | null>(() => {
    const at = searchParams.get('at');
    return isValidSlug(at) ? at : null;
  });

  // Replace keeps the picked listing in the URL so browser back returns to it without extra history entries.
  const syncUrl = (nextView: DiscoverView, at: string | null) => {
    const query = buildDiscoverOrigin(nextView, at).split('?')[1] ?? '';
    setSearchParams(new URLSearchParams(query), { replace: true });
  };
  const setPickedSlug = (slug: string | null) => {
    setPickedSlugState(slug);
    syncUrl(view, slug);
  };
  const setView = (next: DiscoverView) => syncUrl(next, pickedSlug);

  const [drawerOpen, setDrawerOpen] = useState(false);
  const [filtersOpen, setFiltersOpen] = useState(false);
  const [dateOpen, setDateOpen] = useState(false);

  const [snap, setSnap] = useState<SheetSnap>('collapsed');
  const [scrollRequest, setScrollRequest] = useState(0);

  const [search, setSearch] = useState('');
  const [selectedDate, setSelectedDate] = useState<string | null>(null);
  const [sheetFilters, setSheetFilters] =
    useState<SheetFilters>(EMPTY_SHEET_FILTERS);
  const [sortBy, setSortBy] = useState<SortOption>(() =>
    hasPersonalizationPrefs ? 'for-you' : 'top-rated'
  );

  const filteredListings = useMemo(() => {
    const matching = filterDiscoverListings(
      allListings,
      search,
      selectedDate,
      sheetFilters
    );
    return sortDiscoverListings(matching, sortBy, selectedDate, profile);
  }, [allListings, search, selectedDate, sheetFilters, sortBy, profile]);

  // A pin that a filter removed must not stay selected.
  const selectedSlug = filteredListings.some((l) => l.slug === pickedSlug)
    ? pickedSlug
    : null;

  const handlePinSelect = (slug: string) => {
    setPickedSlug(slug);
    setScrollRequest((n) => n + 1);
    setSnap((current) => (current === 'collapsed' ? 'mid' : current));
  };

  const handleShowOnMap = (slug: string) => {
    setPickedSlug(slug);
    setSnap('collapsed');
  };

  const matchedSlugs = useMemo(() => {
    const set = new Set<string>();
    if (!hasPersonalizationPrefs) return set;
    for (const listing of filteredListings) {
      if (getPersonalizationScore(listing, profile).score > 0) {
        set.add(listing.slug);
      }
    }
    return set;
  }, [filteredListings, hasPersonalizationPrefs, profile]);

  const showForYouContext =
    sortBy === 'for-you' && hasPersonalizationPrefs && matchedSlugs.size > 0;

  const firstName = profile.name.trim().split(/\s+/)[0] || 'you';

  const getMatchCountForDraft = useCallback(
    (draft: SheetFilters) =>
      filterDiscoverListings(allListings, search, selectedDate, draft).length,
    [allListings, search, selectedDate]
  );

  const activeFilterCount = useMemo(
    () => countActiveFilters(sheetFilters),
    [sheetFilters]
  );

  const hasActiveFilters = Boolean(
    search.trim() || selectedDate || activeFilterCount > 0
  );

  const allCategoriesActive = sheetFilters.categories.length === 0;

  const handleToggleCategory = (category: ListingCategory) => {
    setSheetFilters((prev) => {
      const exists = prev.categories.includes(category);
      return {
        ...prev,
        categories: exists
          ? prev.categories.filter((c) => c !== category)
          : [...prev.categories, category],
      };
    });
  };

  const handleClearCategories = () => {
    setSheetFilters((prev) => ({ ...prev, categories: [] }));
  };

  const handleResetAllFilters = () => {
    setSearch('');
    setSelectedDate(null);
    setSheetFilters(EMPTY_SHEET_FILTERS);
  };

  const dateHeading = selectedDate ? formatDateShort(selectedDate) : 'Any date';
  const categorySummary = summarizeCategories(sheetFilters.categories);

  return (
    <div className="relative flex flex-1 flex-col overflow-hidden bg-background">
      <header className="flex shrink-0 items-center justify-between px-4 pb-2.5 pt-3.5">
        <button
          type="button"
          onClick={() => setDrawerOpen(true)}
          aria-label="Open menu"
          className="flex h-10 w-10 items-center justify-center rounded-full text-foreground transition hover:bg-secondary active:scale-95"
        >
          <Menu size={22} strokeWidth={2} />
        </button>

        <h1 className="gs-title text-[27px] text-foreground">Discover</h1>

        <button
          type="button"
          onClick={() => setFiltersOpen(true)}
          aria-label={
            activeFilterCount > 0
              ? `Open filters (${activeFilterCount} active)`
              : 'Open filters'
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
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search workshops, studios, areas..."
            aria-label="Search workshops, studios, areas"
            className="h-11 w-full rounded-full border border-border bg-white pl-10 pr-9 text-sm text-foreground placeholder:text-muted-foreground transition focus:border-ink/40 focus:outline-none focus:ring-2 focus:ring-[var(--brand)]/35 disabled:cursor-not-allowed disabled:bg-secondary disabled:text-muted-foreground"
          />
          {search.length > 0 && (
            <button
              type="button"
              onClick={() => setSearch('')}
              aria-label="Clear search"
              className="absolute right-2.5 top-1/2 flex h-6 w-6 -translate-y-1/2 items-center justify-center rounded-full bg-secondary text-muted-foreground transition hover:bg-border hover:text-foreground"
            >
              <X size={13} strokeWidth={2.4} />
            </button>
          )}
        </div>

        <button
          type="button"
          onClick={() => setDateOpen((prev) => !prev)}
          aria-label="Choose a date"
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

      {dateOpen && (
        <DateStrip
          selectedDate={selectedDate}
          onSelectDate={setSelectedDate}
          onDone={() => setDateOpen(false)}
        />
      )}

      <div
        role="region"
        aria-label="Filter by category"
        className="shrink-0 border-b border-border/60 pb-3"
      >
        <div className="no-scrollbar flex items-center gap-2 overflow-x-auto px-4">
          <button
            type="button"
            onClick={handleClearCategories}
            aria-pressed={allCategoriesActive}
            className={`h-9 shrink-0 rounded-full border px-4 text-xs font-bold transition active:scale-95 ${
              allCategoriesActive
                ? 'border-[var(--ink)] bg-[var(--ink)] text-[var(--ink-foreground)] shadow-xs'
                : 'border-border bg-white text-foreground hover:border-[var(--ink)]/40'
            }`}
          >
            All
          </button>

          {discoverCategories.map((category) => {
            const active = sheetFilters.categories.includes(category);
            return (
              <button
                key={category}
                type="button"
                onClick={() => handleToggleCategory(category)}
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
                <span>{category}</span>
              </button>
            );
          })}
        </div>
      </div>

      <div
        role="group"
        aria-label="Discover view"
        className={`relative z-20 flex shrink-0 items-center px-4 py-2 ${
          view === 'swipe' ? 'justify-between' : 'justify-center'
        }`}
      >
        <div className="inline-flex rounded-full border border-border bg-secondary p-0.5">
          {(
            [
              { id: 'map', label: 'Map', Icon: MapIcon },
              { id: 'swipe', label: 'Swipe', Icon: LayoutList },
            ] as const
          ).map(({ id, label, Icon }) => (
            <button
              key={id}
              type="button"
              onClick={() => setView(id)}
              aria-pressed={view === id}
              className={`inline-flex h-8 items-center gap-1.5 rounded-full px-4 text-xs font-bold transition active:scale-95 ${
                view === id
                  ? 'bg-[var(--ink)] text-[var(--ink-foreground)] shadow-xs'
                  : 'text-foreground hover:bg-border/60'
              }`}
            >
              <Icon size={14} strokeWidth={2} aria-hidden="true" />
              {label}
            </button>
          ))}
        </div>
        {view === 'swipe' && (
          <SortDropdown value={sortBy} onChange={setSortBy} align="right" />
        )}
      </div>

      <main className="relative flex-1 overflow-hidden">
        {view === 'swipe' ? (
          <SwipeFeed
            key={filteredListings.map((l) => l.slug).join('|')}
            listings={filteredListings}
            startSlug={selectedSlug}
            selectedDate={selectedDate}
            onCurrentChange={setPickedSlug}
            onResetFilters={handleResetAllFilters}
          />
        ) : (
          <>
        <DiscoverMap
          listings={filteredListings}
          selectedSlug={selectedSlug}
          onSelect={handlePinSelect}
        />
        <ResultsSheet
          snap={snap}
          onSnapChange={setSnap}
          selectedSlug={selectedSlug}
          scrollRequest={scrollRequest}
        >
        <div className="mb-3.5 flex items-end justify-between gap-3">
          <div className="min-w-0">
            <h2 className="gs-title text-[22px] leading-tight text-foreground">
              {dateHeading}
            </h2>
            <p className="mt-0.5 truncate text-xs font-medium text-muted-foreground">
              {listingsLoading
                ? 'Loading live Bangkok listings...'
                : `${categorySummary} · ${filteredListings.length} ${
                    filteredListings.length === 1 ? 'listing' : 'listings'
                  }`}
            </p>
            {showForYouContext && !listingsLoading && (
              <p className="mt-0.5 flex items-center gap-1.5 text-[11.5px] font-semibold text-foreground/80">
                <span
                  className="h-1.5 w-1.5 shrink-0 rounded-full bg-[var(--brand)]"
                  aria-hidden="true"
                />
                <span className="truncate">Picked for {firstName}</span>
              </p>
            )}
          </div>

          <div className="shrink-0">
            <SortDropdown
              value={sortBy}
              onChange={setSortBy}
              align="right"
              onOpen={() =>
                setSnap((current) => (current === 'collapsed' ? 'mid' : current))
              }
            />
          </div>
        </div>

        {listingsLoading ? (
          <ListingGridSkeleton />
        ) : listingsError ? (
          <ListingsLoadError
            message={listingsError}
            onRetry={() => void refreshPublicListings()}
          />
        ) : (
          <ListingCardGrid
            listings={filteredListings}
            selectedDate={selectedDate}
            matchedSlugs={showForYouContext ? matchedSlugs : undefined}
            hasActiveFilters={hasActiveFilters}
            selectedSlug={selectedSlug}
            onShowOnMap={handleShowOnMap}
            onResetFilters={handleResetAllFilters}
          />
        )}
        </ResultsSheet>
          </>
        )}
      </main>

      <NavDrawer open={drawerOpen} onClose={() => setDrawerOpen(false)} />

      <FiltersSheet
        open={filtersOpen}
        filters={sheetFilters}
        categories={discoverCategories}
        getMatchCount={getMatchCountForDraft}
        onApply={(next) => setSheetFilters(next)}
        onClose={() => setFiltersOpen(false)}
      />
    </div>
  );
}

export default DiscoverPage;
