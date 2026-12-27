import { useLanguage } from '../i18n/useLanguage';
import { useCategoryLabel } from '../i18n/useLabels';
import {
  lazy,
  Suspense,
  type ComponentProps,
  useCallback,
  useMemo,
  useState,
} from 'react';
import { useQuery } from '@tanstack/react-query';
import { NotificationBell } from '../components/notifications/NotificationBell';
import { useDiscoverViewed } from '../hooks/useDiscoverViewed';
import { ALL_CATEGORIES } from '../../shared/data/listings';
import { formatDateShort } from '../../shared/utils/format';
import { useProfileSlice } from '../store/appStore';
import { discoverListingsQueryOptions } from '../services/listingCardQueries';
import { useAuthSession } from '../store/auth';
import { isUserSignedIn } from '../utils/authStatus';
import { getPersonalizationScore } from '../utils/personalization';
import { DiscoverScreen } from '../components/discover/DiscoverScreen';
import { SignUpBar } from '../components/discover/SignUpBar';
import { EMPTY_SHEET_FILTERS } from '../utils/discoverFilters';
import { type SheetFilters } from '../utils/discoverFilters';
import {
  countActiveFilters,
  filterDiscoverListings,
  sortDiscoverListings,
} from '../utils/discoverListingQuery';
import type { Listing, ListingCategory, SortOption } from '../../shared/types';
import { lazyPage } from '../i18n/lazyPage';
import { useDiscoverTranslation } from '../i18n/useDiscoverTranslation';
import { usePageTitle } from '../hooks/usePageTitle';

const NavDrawer = lazyPage<
  ComponentProps<typeof import('../components/NavDrawer').NavDrawer>
>(() =>
  import('../components/NavDrawer').then((m) => ({ default: m.NavDrawer })),
);
const DateStrip = lazy(() =>
  import('../components/discover/DateStrip').then((m) => ({
    default: m.DateStrip,
  })),
);
const FiltersSheet = lazy(() =>
  import('../components/discover/FiltersSheet').then((m) => ({
    default: m.FiltersSheet,
  })),
);

const NO_LISTINGS: Listing[] = [];

export function DiscoverPage() {
  const language = useLanguage();
  const { t } = useDiscoverTranslation();
  usePageTitle(t('title'));
  const categoryLabel = useCategoryLabel();
  const discover = useQuery(discoverListingsQueryOptions());
  const allListings = discover.data?.listings ?? NO_LISTINGS;

  useDiscoverViewed();
  const { profile } = useProfileSlice();

  const { user } = useAuthSession();
  const signedIn = isUserSignedIn({
    hasSupabaseUser: Boolean(user),
  });

  const hasPersonalizationPrefs =
    signedIn &&
    (profile.interests.length > 0 ||
      (profile.customCategories?.length ?? 0) > 0 ||
      profile.savedAreas.length > 0);

  const hasOtherCategoryListings = useMemo(
    () => allListings.some((listing) => listing.category === 'Other'),
    [allListings],
  );

  const discoverCategories = useMemo<ListingCategory[]>(
    () =>
      hasOtherCategoryListings ? [...ALL_CATEGORIES, 'Other'] : ALL_CATEGORIES,
    [hasOtherCategoryListings],
  );

  const [drawerOpen, setDrawerOpen] = useState(false);
  const [filtersOpen, setFiltersOpen] = useState(false);
  const [dateOpen, setDateOpen] = useState(false);

  const [search, setSearch] = useState('');
  const [selectedDate, setSelectedDate] = useState<string | null>(null);
  const [sheetFilters, setSheetFilters] =
    useState<SheetFilters>(EMPTY_SHEET_FILTERS);
  const [sortBy, setSortBy] = useState<SortOption>(() =>
    hasPersonalizationPrefs ? 'for-you' : 'top-rated',
  );

  const filteredListings = useMemo(() => {
    const matching = filterDiscoverListings(
      allListings,
      search,
      selectedDate,
      sheetFilters,
    );
    return sortDiscoverListings(matching, sortBy, selectedDate, profile);
  }, [allListings, search, selectedDate, sheetFilters, sortBy, profile]);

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

  const firstName = profile.name.trim().split(/\s+/)[0] ?? '';

  const getMatchCountForDraft = useCallback(
    (draft: SheetFilters) =>
      filterDiscoverListings(allListings, search, selectedDate, draft).length,
    [allListings, search, selectedDate],
  );

  const activeFilterCount = useMemo(
    () => countActiveFilters(sheetFilters),
    [sheetFilters],
  );

  const hasActiveFilters = Boolean(
    search.trim() || selectedDate || activeFilterCount > 0,
  );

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

  const dateHeading = selectedDate
    ? formatDateShort(selectedDate, language)
    : null;
  const categorySummary =
    sheetFilters.categories.map(categoryLabel).join(', ') || null;

  return (
    <DiscoverScreen
      listings={filteredListings}
      listingCount={filteredListings.length}
      listingsLoading={discover.isPending}
      // A failed refresh keeps the cards on screen
      listingsError={discover.isLoadingError ? discover.error.message : null}
      search={search}
      selectedDate={selectedDate}
      dateOpen={dateOpen}
      dateHeading={dateHeading}
      activeFilterCount={activeFilterCount}
      categories={discoverCategories}
      selectedCategories={sheetFilters.categories}
      categorySummary={categorySummary}
      showForYouContext={showForYouContext}
      firstName={firstName}
      sortBy={sortBy}
      matchedSlugs={showForYouContext ? matchedSlugs : undefined}
      hasActiveFilters={hasActiveFilters}
      onOpenMenu={() => setDrawerOpen(true)}
      headerAction={<NotificationBell from="/discover" />}
      onOpenFilters={() => setFiltersOpen(true)}
      onSearchChange={setSearch}
      onToggleDate={() => setDateOpen((prev) => !prev)}
      onToggleCategory={handleToggleCategory}
      onClearCategories={handleClearCategories}
      onSortChange={setSortBy}
      onResetFilters={handleResetAllFilters}
      onRetry={() => void discover.refetch()}
      dateStrip={
        dateOpen ? (
          <Suspense fallback={null}>
            <DateStrip
              listings={allListings}
              selectedDate={selectedDate}
              onSelectDate={setSelectedDate}
              onDone={() => setDateOpen(false)}
            />
          </Suspense>
        ) : null
      }
      bottomBar={<SignUpBar />}
      overlays={
        <>
          {drawerOpen && (
            <Suspense fallback={null}>
              <NavDrawer open onClose={() => setDrawerOpen(false)} />
            </Suspense>
          )}

          {filtersOpen && (
            <Suspense fallback={null}>
              <FiltersSheet
                open
                filters={sheetFilters}
                categories={discoverCategories}
                getMatchCount={getMatchCountForDraft}
                onApply={(next) => setSheetFilters(next)}
                onClose={() => setFiltersOpen(false)}
              />
            </Suspense>
          )}
        </>
      }
    />
  );
}

export default DiscoverPage;
