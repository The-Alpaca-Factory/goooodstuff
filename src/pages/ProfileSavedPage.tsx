import { useMemo, useState } from 'react';
import { ArrowLeft, ChevronDown, Compass, Heart } from 'lucide-react';
import { Link } from 'react-router-dom';
import type { ListingCategory } from '../../shared/types';
import { LoadingScreen } from '../components/LoadingScreen';
import { SavedActivityCard } from '../components/profile/SavedActivityCard';
import { usePageTitle } from '../hooks/usePageTitle';
import { useSavedListings } from '../hooks/useSavedListings';
import { useCategoryLabel } from '../i18n/useLabels';
import { useProfileTranslation } from '../i18n/useProfileTranslation';
import { useAppStore } from '../store/appStore';
import {
  filterAndSortSavedListings,
  getSavedCategoryCounts,
  type SavedSortOption,
} from '../utils/savedListingsFilter';

const SORT_OPTIONS: {
  value: SavedSortOption;
  labelKey:
    | 'saved.sort.recent'
    | 'saved.sort.priceLow'
    | 'saved.sort.priceHigh'
    | 'saved.sort.topRated';
}[] = [
  { value: 'recent', labelKey: 'saved.sort.recent' },
  { value: 'price-low', labelKey: 'saved.sort.priceLow' },
  { value: 'price-high', labelKey: 'saved.sort.priceHigh' },
  { value: 'top-rated', labelKey: 'saved.sort.topRated' },
];

export default function ProfileSavedPage() {
  const { savedSlugs, savedStatus, retrySaved, toggleSave, showToast } =
    useAppStore();
  const { t } = useProfileTranslation();
  const categoryLabel = useCategoryLabel();
  usePageTitle(t('saved.title'));

  const saved = useSavedListings(savedSlugs, savedStatus, retrySaved);
  const [selectedCategory, setSelectedCategory] = useState<
    ListingCategory | 'all'
  >('all');
  const [sortBy, setSortBy] = useState<SavedSortOption>('recent');

  const categoryCounts = useMemo(
    () => getSavedCategoryCounts(saved.listings),
    [saved.listings],
  );

  const activeCategory: ListingCategory | 'all' =
    selectedCategory === 'all' ||
    categoryCounts.some((item) => item.category === selectedCategory)
      ? selectedCategory
      : 'all';

  const filteredListings = useMemo(
    () => filterAndSortSavedListings(saved.listings, activeCategory, sortBy),
    [saved.listings, activeCategory, sortBy],
  );

  const activeSortLabelKey =
    SORT_OPTIONS.find((option) => option.value === sortBy)?.labelKey ??
    'saved.sort.recent';

  const handleRemove = (slug: string) => {
    toggleSave(slug);
    showToast(t('saved.removedToast'));
  };

  return (
    <div className="flex min-h-0 flex-1 flex-col bg-background">
      <header className="flex shrink-0 items-center justify-between px-5 pb-3 pt-5">
        <Link
          to="/profile"
          aria-label={t('common:back')}
          className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-secondary text-foreground transition hover:bg-border/70 active:scale-95"
        >
          <ArrowLeft size={20} aria-hidden="true" />
        </Link>
        <h1 className="gs-title text-[26px] leading-7 text-foreground">
          {t('saved.title')}
        </h1>
        <div className="h-11 w-11 shrink-0" aria-hidden="true" />
      </header>

      <main className="flex-1 overflow-y-auto px-5 pb-10 pt-2">
        {saved.loading ? (
          <div className="flex rounded-3xl border border-border bg-card py-7">
            <LoadingScreen message={t('saved.loading')} />
          </div>
        ) : saved.failed ? (
          <div
            role="alert"
            className="rounded-3xl border border-border bg-card px-5 py-7 text-center"
          >
            <p className="text-sm font-medium text-foreground">
              {t('saved.loadFailed')}
            </p>
            <button
              type="button"
              onClick={saved.retry}
              className="gs-btn mt-4 bg-brand px-8 text-brand-foreground"
            >
              {t('common:retry')}
            </button>
          </div>
        ) : saved.listings.length === 0 ? (
          <div className="rounded-3xl border border-dashed border-border bg-secondary/40 px-5 py-7 text-center">
            <div className="mx-auto flex h-11 w-11 items-center justify-center rounded-full bg-card text-muted-foreground shadow-2xs">
              <Heart size={19} aria-hidden="true" />
            </div>
            <p className="mt-3 text-[15px] font-bold text-foreground">
              {t('saved.emptyTitle')}
            </p>
            <p className="mt-1 text-[13px] text-muted-foreground">
              {t('saved.emptyBody')}
            </p>
            <Link
              to="/"
              className="mt-4 inline-flex items-center gap-1.5 rounded-full bg-ink px-4 py-2 text-xs font-bold uppercase tracking-wider text-ink-foreground transition hover:opacity-90"
            >
              <Compass size={14} aria-hidden="true" />
              {t('saved.explore')}
            </Link>
          </div>
        ) : (
          <div className="flex flex-col gap-4">
            <div
              role="group"
              aria-label={t('saved.title')}
              className="-mx-5 flex gap-2 overflow-x-auto px-5 no-scrollbar"
            >
              <button
                type="button"
                aria-pressed={activeCategory === 'all'}
                onClick={() => setSelectedCategory('all')}
                className={
                  activeCategory === 'all'
                    ? 'min-h-[40px] shrink-0 whitespace-nowrap rounded-full border border-ink bg-ink px-3.5 py-2.5 text-[13px] font-semibold leading-[18px] text-ink-foreground transition'
                    : 'min-h-[40px] shrink-0 whitespace-nowrap rounded-full border border-border bg-background px-3.5 py-2.5 text-[13px] font-semibold leading-[18px] text-foreground transition hover:bg-secondary/60'
                }
              >
                {t('saved.allFilter', { count: saved.listings.length })}
              </button>
              {categoryCounts.map(({ category, count }) => {
                const isActive = activeCategory === category;
                return (
                  <button
                    key={category}
                    type="button"
                    aria-pressed={isActive}
                    onClick={() => setSelectedCategory(category)}
                    className={
                      isActive
                        ? 'min-h-[40px] shrink-0 whitespace-nowrap rounded-full border border-ink bg-ink px-3.5 py-2.5 text-[13px] font-semibold leading-[18px] text-ink-foreground transition'
                        : 'min-h-[40px] shrink-0 whitespace-nowrap rounded-full border border-border bg-background px-3.5 py-2.5 text-[13px] font-semibold leading-[18px] text-foreground transition hover:bg-secondary/60'
                    }
                  >
                    {t('saved.categoryFilter', {
                      category: categoryLabel(category),
                      count,
                    })}
                  </button>
                );
              })}
            </div>

            <div className="flex items-center justify-between gap-2">
              <p className="text-[12px] font-semibold leading-4 text-muted-foreground">
                {t('saved.experiencesCount', {
                  count: filteredListings.length,
                })}
              </p>
              <div className="relative inline-flex shrink-0 items-center gap-1 rounded-lg focus-within:ring-2 focus-within:ring-ink">
                <span className="text-[12px] font-semibold leading-4 text-foreground">
                  {t(activeSortLabelKey)}
                </span>
                <ChevronDown
                  size={14}
                  className="text-foreground"
                  aria-hidden="true"
                />
                <select
                  aria-label={t(activeSortLabelKey)}
                  value={sortBy}
                  onChange={(e) => setSortBy(e.target.value as SavedSortOption)}
                  className="absolute inset-0 h-full w-full cursor-pointer opacity-0"
                >
                  {SORT_OPTIONS.map((option) => (
                    <option key={option.value} value={option.value}>
                      {t(option.labelKey)}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div className="space-y-2.5">
              {filteredListings.map((listing) => (
                <SavedActivityCard
                  key={listing.slug}
                  listing={listing}
                  originPath="/profile/saved"
                  onRemove={handleRemove}
                />
              ))}
            </div>
          </div>
        )}
      </main>
    </div>
  );
}
