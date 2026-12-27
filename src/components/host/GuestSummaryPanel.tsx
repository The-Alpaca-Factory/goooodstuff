import { useLanguage } from '../../i18n/useLanguage';
import { AlertTriangle, RefreshCw, Users } from 'lucide-react';
import {
  formatAdultUnit,
  formatDateShort,
  formatListingPriceLabel,
  formatPrice,
} from '../../../shared/utils/format';
import type { Listing } from '../../../shared/types';
import type {
  GuestSummaryStats,
  HostStatusFilter,
} from '../../utils/hostGuestsBuckets';
import { useHostGuestsTranslation } from '../../i18n/useHostGuestsTranslation';
import { useNeighborhoodLabel } from '../../i18n/useLabels';

interface GuestSummaryPanelProps {
  listing: Listing;
  summaryStats: GuestSummaryStats;
  selectedDate: string;
  statusFilter: HostStatusFilter;
  onStatusFilterChange: (filter: HostStatusFilter) => void;
}

export function GuestSummaryPanel({
  listing,
  summaryStats,
  selectedDate,
  statusFilter,
  onStatusFilterChange,
}: GuestSummaryPanelProps) {
  const language = useLanguage();
  const { t } = useHostGuestsTranslation();
  const neighborhoodName = useNeighborhoodLabel();
  const isPaused = listing.status === 'paused';

  return (
    <>
      {summaryStats.overdueCount > 0 && (
        <div
          role="status"
          className="flex items-center justify-between gap-3 rounded-2xl border border-orange-300 bg-orange-50 px-3.5 py-3 text-[12px] text-orange-950"
        >
          <div className="flex items-start gap-2">
            <AlertTriangle
              size={16}
              className="mt-0.5 shrink-0 text-orange-600"
              aria-hidden="true"
            />
            <div>
              <p className="font-bold">
                {t('summary.overdue', { count: summaryStats.overdueCount })}
              </p>
              <p className="mt-0.5 text-[11px] text-orange-900/80">
                {t('summary.overdueBody')}
              </p>
            </div>
          </div>
          {statusFilter !== 'pending' && (
            <button
              type="button"
              onClick={() => onStatusFilterChange('pending')}
              className="shrink-0 rounded-full bg-ink px-3 py-1.5 text-[11px] font-bold text-ink-foreground transition hover:opacity-90 active:scale-95"
            >
              {t('summary.review')}
            </button>
          )}
        </div>
      )}

      {summaryStats.refundPendingCount > 0 && (
        <div
          role="status"
          className="flex items-center justify-between gap-3 rounded-2xl border border-amber-300 bg-amber-50 px-3.5 py-3 text-[12px] text-amber-950"
        >
          <div className="flex items-start gap-2">
            <RefreshCw
              size={15}
              className="mt-0.5 shrink-0 text-amber-700"
              aria-hidden="true"
            />
            <div>
              <p className="font-bold">
                {t('summary.refunds', {
                  count: summaryStats.refundPendingCount,
                })}
              </p>
              <p className="mt-0.5 text-[11px] text-amber-900/80">
                {t('summary.refundsBody')}
              </p>
            </div>
          </div>
          {statusFilter !== 'refund_pending' && (
            <button
              type="button"
              onClick={() => onStatusFilterChange('refund_pending')}
              className="shrink-0 rounded-full bg-ink px-3 py-1.5 text-[11px] font-bold text-ink-foreground transition hover:opacity-90 active:scale-95"
            >
              {t('summary.view')}
            </button>
          )}
        </div>
      )}

      <section
        aria-label={t('summary.label')}
        className="rounded-3xl border border-border bg-card p-4 shadow-2xs"
      >
        <div className="flex items-center gap-3">
          {listing.images[0]?.url ? (
            <img
              src={listing.images[0].url}
              alt={listing.title}
              decoding="async"
              width={48}
              height={48}
              className="h-12 w-12 shrink-0 rounded-2xl object-cover"
            />
          ) : (
            <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-secondary text-muted-foreground">
              <Users size={18} />
            </div>
          )}

          <div className="min-w-0 flex-1">
            <div className="flex items-center justify-between gap-2">
              <h2 className="truncate text-[15px] font-bold text-foreground">
                {listing.title}
              </h2>
              <span
                className={`inline-flex shrink-0 items-center gap-1.5 rounded-full px-2.5 py-0.5 text-[11px] font-bold ${
                  isPaused
                    ? 'bg-secondary text-muted-foreground'
                    : 'bg-brand/20 text-brand-foreground'
                }`}
              >
                <span
                  className={`h-1.5 w-1.5 rounded-full ${
                    isPaused ? 'bg-muted-foreground' : 'bg-brand-foreground'
                  }`}
                  aria-hidden="true"
                />
                {isPaused ? t('summary.paused') : t('summary.published')}
              </span>
            </div>
            <p className="mt-0.5 truncate text-[12px] text-muted-foreground">
              {neighborhoodName(listing.neighborhood)} ·{' '}
              {formatListingPriceLabel(listing, language)}{' '}
              {formatAdultUnit(language)}
              {selectedDate !== 'all'
                ? ` · ${formatDateShort(selectedDate, language)}`
                : ''}
            </p>
          </div>
        </div>

        <div className="mt-3.5 grid grid-cols-3 gap-2">
          <div className="rounded-2xl bg-secondary px-3 py-2.5">
            <p className="text-[11px] font-semibold text-muted-foreground">
              {t('summary.bookedSeats')}
            </p>
            <p className="mt-1 flex items-baseline gap-1 text-[18px] font-bold tabular-nums leading-none text-foreground">
              <span>{summaryStats.bookedSeats}</span>
              <span className="text-[11px] font-semibold text-muted-foreground">
                / {summaryStats.capacityForScope}
              </span>
            </p>
          </div>

          <div className="rounded-2xl bg-secondary px-3 py-2.5">
            <p className="text-[11px] font-semibold text-muted-foreground">
              {t('summary.checkedIn')}
            </p>
            <p className="mt-1 text-[18px] font-bold tabular-nums leading-none text-foreground">
              {summaryStats.checkedInBookings}
            </p>
          </div>

          <div className="rounded-2xl bg-secondary px-3 py-2.5">
            <p className="text-[11px] font-semibold text-muted-foreground">
              {t('summary.revenue')}
            </p>
            <p className="mt-1 truncate text-[17px] font-bold tabular-nums leading-none text-foreground">
              {formatPrice(summaryStats.revenue, language)}
            </p>
          </div>
        </div>
      </section>
    </>
  );
}
