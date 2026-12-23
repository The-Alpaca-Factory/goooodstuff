import { useDiscoverTranslation } from '../../i18n/useDiscoverTranslation';

export function ListingGridSkeleton() {
  const { t } = useDiscoverTranslation();
  return (
    <div
      className="grid grid-cols-2 gap-3.5"
      aria-label={t('loadingListings')}
      aria-busy="true"
    >
      {Array.from({ length: 4 }).map((_, idx) => (
        <div
          key={`skeleton-${idx}`}
          className="flex flex-col overflow-hidden rounded-[24px] bg-secondary/75"
        >
          <div className="aspect-[4/3] w-full animate-pulse rounded-[22px] bg-border/60" />
          <div className="space-y-2 px-3 pb-3 pt-2.5">
            <div className="h-4 w-4/5 animate-pulse rounded bg-border/70" />
            <div className="h-3 w-3/5 animate-pulse rounded bg-border/50" />
            <div className="mt-2 flex items-center justify-between">
              <div className="h-3.5 w-12 animate-pulse rounded bg-border/60" />
              <div className="h-3 w-10 animate-pulse rounded bg-border/50" />
            </div>
          </div>
        </div>
      ))}
    </div>
  );
}
