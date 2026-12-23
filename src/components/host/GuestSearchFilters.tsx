import { Copy, Download, Search, X } from 'lucide-react';
import {
  STATUS_FILTERS,
  type HostStatusFilter,
  type StatusCounts,
} from '../../utils/hostGuestsBuckets';
import { useHostGuestsTranslation } from '../../i18n/useHostGuestsTranslation';

interface GuestSearchFiltersProps {
  searchQuery: string;
  statusFilter: HostStatusFilter;
  statusCounts: StatusCounts;
  filteredCount: number;
  totalCount: number;
  hasFilteredGuests: boolean;
  onSearchChange: (query: string) => void;
  onStatusFilterChange: (filter: HostStatusFilter) => void;
  onCopyCsv: () => void | Promise<void>;
  onExportCsv: () => void;
}

export function GuestSearchFilters({
  searchQuery,
  statusFilter,
  statusCounts,
  filteredCount,
  totalCount,
  hasFilteredGuests,
  onSearchChange,
  onStatusFilterChange,
  onCopyCsv,
  onExportCsv,
}: GuestSearchFiltersProps) {
  const { t } = useHostGuestsTranslation();
  return (
    <section aria-label={t('search.label')} className="space-y-3">
      <div className="relative">
        <Search
          size={16}
          className="pointer-events-none absolute left-4 top-1/2 -translate-y-1/2 text-muted-foreground"
          aria-hidden="true"
        />
        <input
          type="search"
          value={searchQuery}
          onChange={(e) => onSearchChange(e.target.value)}
          placeholder={t('search.placeholder')}
          aria-label={t('search.inputLabel')}
          className="w-full rounded-full border border-border bg-white py-2.5 pl-10 pr-10 text-[13px] text-foreground placeholder:text-muted-foreground transition focus:border-ink focus:outline-none focus:ring-2 focus:ring-ink/10 disabled:cursor-not-allowed disabled:bg-secondary disabled:text-muted-foreground"
        />
        {searchQuery && (
          <button
            type="button"
            onClick={() => onSearchChange('')}
            aria-label={t('search.clear')}
            className="absolute right-2.5 top-1/2 flex h-6 w-6 -translate-y-1/2 items-center justify-center rounded-full bg-border/70 text-foreground transition hover:bg-border"
          >
            <X size={13} />
          </button>
        )}
      </div>

      <div
        className="no-scrollbar -mx-5 flex gap-1.5 overflow-x-auto px-5"
        role="tablist"
        aria-label={t('search.statusFilter')}
      >
        {STATUS_FILTERS.map(({ id }) => {
          const active = statusFilter === id;
          const count = statusCounts[id];
          const showOverdueBadge =
            id === 'pending' && statusCounts.overduePending > 0;
          return (
            <button
              key={id}
              type="button"
              role="tab"
              aria-selected={active}
              onClick={() => onStatusFilterChange(id)}
              className={`inline-flex shrink-0 items-center gap-1.5 rounded-full border px-3 py-1.5 text-[12px] font-bold transition active:scale-95 ${
                active
                  ? 'border-[var(--ink)] bg-[var(--ink)] text-[var(--ink-foreground)] shadow-xs'
                  : 'border-border bg-white text-foreground hover:border-[var(--ink)]/40'
              }`}
            >
              <span>{t(`filters.${id}`)}</span>
              <span
                className={`inline-flex min-w-[1.1rem] items-center justify-center rounded-full px-1.5 py-0.5 text-[10px] font-bold leading-none ${
                  active
                    ? 'bg-brand text-brand-foreground'
                    : (id === 'pending' || id === 'refund_pending') && count > 0
                      ? 'bg-amber-100 text-amber-900'
                      : 'bg-secondary text-foreground'
                }`}
              >
                {count}
              </span>
              {showOverdueBadge && (
                <span
                  title={t('search.overdue', {
                    count: statusCounts.overduePending,
                  })}
                  className="inline-flex items-center gap-0.5 rounded-full bg-orange-500 px-1.5 py-0.5 text-[9px] font-extrabold uppercase tracking-wide text-white"
                >
                  &gt;12h
                </span>
              )}
            </button>
          );
        })}
      </div>

      <div className="flex items-center justify-between gap-2 rounded-2xl bg-secondary/65 px-3.5 py-2">
        <span className="text-[12px] font-semibold text-muted-foreground">
          {totalCount !== filteredCount
            ? t('search.countOf', { count: filteredCount, total: totalCount })
            : t('search.count', { count: filteredCount })}
        </span>

        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={() => void onCopyCsv()}
            aria-disabled={!hasFilteredGuests}
            className={`inline-flex items-center gap-1.5 rounded-full border border-border bg-card px-3 py-1.5 text-[12px] font-bold transition active:scale-95 ${
              hasFilteredGuests
                ? 'text-foreground hover:bg-secondary'
                : 'text-muted-foreground opacity-60'
            }`}
          >
            <Copy size={12} aria-hidden="true" />
            <span>{t('csv.copy')}</span>
          </button>
          <button
            type="button"
            onClick={onExportCsv}
            aria-disabled={!hasFilteredGuests}
            className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 text-[12px] font-bold transition active:scale-95 ${
              hasFilteredGuests
                ? 'bg-ink text-ink-foreground hover:opacity-90'
                : 'border border-border bg-card text-muted-foreground opacity-60'
            }`}
          >
            <Download size={12} aria-hidden="true" />
            <span>{t('csv.export')}</span>
          </button>
        </div>
      </div>
    </section>
  );
}
