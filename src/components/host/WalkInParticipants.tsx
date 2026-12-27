import { useLanguage } from '../../i18n/useLanguage';
import { Minus, Plus } from 'lucide-react';
import { formatPrice, formatPriceEach } from '../../../shared/utils/format';
import type { Listing } from '../../../shared/types';
import type { OptionQuantities } from '../../utils/bookingOptions';
import { PackageOptionsSteppers } from '../booking/PackageOptionsSteppers';
import type { WalkInFormApi } from './useWalkInForm';
import { useHostGuestsTranslation } from '../../i18n/useHostGuestsTranslation';

export function WalkInParticipants({
  form,
  listing,
  adults,
  youth,
  selectedOptions = {},
  onChangeOptionQuantity,
  totalGuests,
  maxGuests,
  liveTotal,
  submitting,
  sessionHasNoCapacity,
  needsSession,
  onEdit,
}: {
  form: WalkInFormApi;
  listing: Listing;
  adults: number;
  youth: number;
  selectedOptions?: OptionQuantities;
  onChangeOptionQuantity?: (optionId: string, nextQuantity: number) => void;
  totalGuests: number;
  maxGuests: number;
  liveTotal: number;
  submitting: boolean;
  sessionHasNoCapacity: boolean;
  needsSession: boolean;
  onEdit: () => void;
}) {
  const language = useLanguage();
  const { t } = useHostGuestsTranslation();
  const pricingOptions = listing.pricingOptions ?? [];
  const hasPackages =
    pricingOptions.length > 0 && Boolean(onChangeOptionQuantity);

  return (
    <div>
      <div className="flex items-baseline justify-between">
        <p className="text-[13px] font-bold text-foreground">
          {hasPackages ? t('walkIn.packages') : t('walkIn.participants')}
        </p>
        <span className="text-[12px] font-medium text-muted-foreground">
          {needsSession
            ? null
            : sessionHasNoCapacity
              ? t('walkIn.isFull')
              : t('walkIn.ofLeft', { total: totalGuests, max: maxGuests })}
        </span>
      </div>

      {hasPackages && onChangeOptionQuantity ? (
        <div className="mt-2 space-y-3 rounded-3xl border border-border bg-secondary/50 p-4">
          <PackageOptionsSteppers
            pricingOptions={pricingOptions}
            quantities={selectedOptions}
            maxSelectableSeats={maxGuests}
            disabled={submitting || sessionHasNoCapacity || needsSession}
            compact
            onChangeQuantity={onChangeOptionQuantity}
          />
          <div className="flex items-center justify-between px-1">
            <span className="text-[13px] font-semibold text-muted-foreground">
              {t('walkIn.total')}
            </span>
            <span className="text-[17px] font-bold tabular-nums text-foreground">
              {formatPrice(liveTotal, language)}
            </span>
          </div>
        </div>
      ) : (
        <div className="mt-2 space-y-3 rounded-3xl border border-border bg-secondary/50 p-4">
          <div className="flex items-center justify-between gap-3">
            <div>
              <p className="text-[14px] font-bold text-foreground">
                {t('walkIn.adult')}
              </p>
              <p className="text-[12px] text-muted-foreground">
                {formatPriceEach(listing.price, language)}
              </p>
            </div>
            <div className="flex items-center gap-2.5">
              <button
                type="button"
                onClick={() => {
                  onEdit();
                  form.setFieldValue('adults', (a) =>
                    a > 0 && a + youth > 1 ? a - 1 : a,
                  );
                }}
                disabled={submitting || adults <= 0 || totalGuests <= 1}
                aria-label={t('walkIn.lessAdults')}
                className="flex h-8 w-8 items-center justify-center rounded-full border border-border bg-background text-foreground transition hover:bg-secondary active:scale-95 disabled:opacity-35"
              >
                <Minus size={14} />
              </button>
              <span
                className="min-w-[1.5rem] text-center text-[15px] font-bold tabular-nums text-foreground"
                aria-live="polite"
              >
                {adults}
              </span>
              <button
                type="button"
                onClick={() => {
                  onEdit();
                  form.setFieldValue('adults', (a) =>
                    totalGuests < maxGuests ? a + 1 : a,
                  );
                }}
                disabled={submitting || totalGuests >= maxGuests}
                aria-label={t('walkIn.moreAdults')}
                className="flex h-8 w-8 items-center justify-center rounded-full border border-border bg-background text-foreground transition hover:bg-secondary active:scale-95 disabled:opacity-35"
              >
                <Plus size={14} />
              </button>
            </div>
          </div>

          {listing.youthAllowed && (
            <div className="flex items-center justify-between gap-3 border-t border-border/70 pt-3">
              <div>
                <p className="text-[14px] font-bold text-foreground">
                  {t('walkIn.youth')}
                </p>
                <p className="text-[12px] text-muted-foreground">
                  {formatPriceEach(listing.youthPrice, language)}
                </p>
              </div>
              <div className="flex items-center gap-2.5">
                <button
                  type="button"
                  onClick={() => {
                    onEdit();
                    form.setFieldValue('youth', (y) =>
                      y > 0 && adults + y > 1 ? y - 1 : y,
                    );
                  }}
                  disabled={submitting || youth <= 0 || totalGuests <= 1}
                  aria-label={t('walkIn.lessYouth')}
                  className="flex h-8 w-8 items-center justify-center rounded-full border border-border bg-background text-foreground transition hover:bg-secondary active:scale-95 disabled:opacity-35"
                >
                  <Minus size={14} />
                </button>
                <span
                  className="min-w-[1.5rem] text-center text-[15px] font-bold tabular-nums text-foreground"
                  aria-live="polite"
                >
                  {youth}
                </span>
                <button
                  type="button"
                  onClick={() => {
                    onEdit();
                    form.setFieldValue('youth', (y) =>
                      totalGuests < maxGuests ? y + 1 : y,
                    );
                  }}
                  disabled={submitting || totalGuests >= maxGuests}
                  aria-label={t('walkIn.moreYouth')}
                  className="flex h-8 w-8 items-center justify-center rounded-full border border-border bg-background text-foreground transition hover:bg-secondary active:scale-95 disabled:opacity-35"
                >
                  <Plus size={14} />
                </button>
              </div>
            </div>
          )}

          <div className="flex items-center justify-between border-t border-border/70 pt-3">
            <span className="text-[13px] font-semibold text-muted-foreground">
              {t('walkIn.total')}
            </span>
            <span className="text-[17px] font-bold tabular-nums text-foreground">
              {formatPrice(liveTotal, language)}
            </span>
          </div>
        </div>
      )}
    </div>
  );
}
