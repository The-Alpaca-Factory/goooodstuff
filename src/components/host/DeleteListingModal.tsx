import { useLanguage } from '../../i18n/useLanguage';
import { useEffect } from 'react';
import { Trash2, X } from 'lucide-react';
import { Trans } from 'react-i18next';
import { useHostDashboardTranslation } from '../../i18n/useHostDashboardTranslation';
import type { HostListingBookingSummary } from '../../services/hostGuestsService';
import type { Listing } from '../../../shared/types';
import { formatListingPriceLabel } from '../../../shared/utils/format';
import { useNeighborhoodLabel } from '../../i18n/useLabels';

interface DeleteListingModalProps {
  listing: Listing | null;
  blockers?: Partial<HostListingBookingSummary>;
  onClose: () => void;
  onConfirm: (slug: string) => void;
}

export function DeleteListingModal({
  listing,
  blockers,
  onClose,
  onConfirm,
}: DeleteListingModalProps) {
  const language = useLanguage();
  const { t } = useHostDashboardTranslation();
  const neighborhoodName = useNeighborhoodLabel();
  useEffect(() => {
    if (!listing) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [listing, onClose]);

  if (!listing) return null;

  const reasons = (
    [
      ['delete.blockedPending', blockers?.pendingSlipsCount],
      ['delete.blockedRefund', blockers?.refundPendingCount],
      ['delete.blockedUpcoming', blockers?.upcomingConfirmedCount],
    ] as const
  ).flatMap(([key, count]) => (count ? [{ key, count }] : []));
  const blocked = reasons.length > 0;

  return (
    <div
      className="fixed inset-0 z-50 flex justify-center"
      role="dialog"
      aria-modal="true"
      aria-label={t('delete.dialog')}
    >
      <div className="relative flex h-full w-full max-w-md items-end justify-center p-4 pt-[max(1rem,env(safe-area-inset-top))] pb-[max(1rem,env(safe-area-inset-bottom))] sm:items-center">
        <button
          type="button"
          aria-label={t('host:closeModal')}
          onClick={onClose}
          className="absolute inset-0 bg-ink/50 backdrop-blur-[2px]"
        />

        <div className="relative z-10 w-full rounded-[28px] bg-background p-6 shadow-2xl">
          <button
            type="button"
            onClick={onClose}
            aria-label={t('host:close')}
            className="absolute right-4 top-4 flex h-9 w-9 items-center justify-center rounded-full bg-secondary text-foreground transition hover:bg-border/70 active:scale-95"
          >
            <X size={17} />
          </button>

          <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-destructive/10 text-destructive">
            <Trash2 size={22} />
          </div>

          <h2 className="gs-title mt-4 text-[28px] text-foreground">
            {blocked ? t('delete.blockedTitle') : t('delete.title')}
          </h2>
          {!blocked && (
            <p className="mt-2 text-[14px] leading-relaxed text-muted-foreground">
              <Trans
                t={t}
                i18nKey={
                  listing.status === 'paused'
                    ? 'delete.removedStudio'
                    : 'delete.removedDiscover'
                }
                values={{
                  title: listing.title,
                  neighborhood: neighborhoodName(listing.neighborhood),
                  price: formatListingPriceLabel(listing, language),
                }}
                components={{
                  b: <span className="font-semibold text-foreground" />,
                }}
              />
            </p>
          )}

          {blocked ? (
            <ul className="mt-4 space-y-1.5 rounded-2xl border border-destructive/20 bg-destructive/5 px-4 py-3 text-[13px] text-foreground/85">
              {reasons.map(({ key, count }) => (
                <li key={key}>{t(key, { count })}</li>
              ))}
            </ul>
          ) : (
            <div className="mt-4 rounded-2xl bg-secondary px-4 py-3 text-[13px] text-muted-foreground">
              {listing.status === 'paused'
                ? t('delete.undoneDraft')
                : t('delete.undonePublished')}
            </div>
          )}

          <div className="mt-6 flex flex-col gap-2.5">
            {!blocked && (
              <button
                type="button"
                onClick={() => onConfirm(listing.slug)}
                className="gs-btn w-full bg-destructive text-white hover:brightness-95"
              >
                {t('delete.confirm')}
              </button>
            )}
            <button
              type="button"
              onClick={onClose}
              className="gs-btn w-full border border-border bg-background text-foreground hover:bg-secondary"
            >
              {t('delete.keep')}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
