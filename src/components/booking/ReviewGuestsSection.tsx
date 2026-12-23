import { useLanguage } from '../../i18n/useLanguage';
import { Minus, Plus } from 'lucide-react';
import { formatPrice, formatPriceEach } from '../../utils/format';
import type { Listing } from '../../types';
import type { OptionQuantities } from '../../utils/bookingOptions';
import { PackageOptionsSteppers } from './PackageOptionsSteppers';

interface ReviewGuestsSectionProps {
  listing: Listing;
  safeAdults: number;
  youths: number;
  totalGuests: number;
  maxGuests: number;
  isFreeListing: boolean;
  isSessionSoldOut: boolean;
  optionQuantities?: OptionQuantities;
  onChangeOptionQuantity?: (optionId: string, nextQuantity: number) => void;
  onDecreaseAdults: () => void;
  onIncreaseAdults: () => void;
  onDecreaseYouths: () => void;
  onIncreaseYouths: () => void;
}

export function ReviewGuestsSection({
  listing,
  safeAdults,
  youths,
  totalGuests,
  maxGuests,
  isFreeListing,
  isSessionSoldOut,
  optionQuantities = {},
  onChangeOptionQuantity,
  onDecreaseAdults,
  onIncreaseAdults,
  onDecreaseYouths,
  onIncreaseYouths,
}: ReviewGuestsSectionProps) {
  const language = useLanguage();
  const pricingOptions = listing.pricingOptions ?? [];
  const hasPackages =
    pricingOptions.length > 0 && Boolean(onChangeOptionQuantity);

  if (hasPackages && onChangeOptionQuantity) {
    return (
      <section aria-label="Packages">
        <div className="flex items-baseline justify-between">
          <h2 className="text-[15px] font-bold text-foreground">
            Package options
          </h2>
          <span className="text-xs font-medium text-muted-foreground">
            {totalGuests} / {Math.max(1, maxGuests)} max
          </span>
        </div>

        <div className="mt-3">
          <PackageOptionsSteppers
            pricingOptions={pricingOptions}
            quantities={optionQuantities}
            maxSelectableSeats={maxGuests}
            disabled={maxGuests < 1}
            onChangeQuantity={onChangeOptionQuantity}
          />
        </div>
      </section>
    );
  }

  return (
    <section aria-label="Guests">
      <div className="flex items-baseline justify-between">
        <h2 className="text-[15px] font-bold text-foreground">Guests</h2>
        <span className="text-xs font-medium text-muted-foreground">
          {totalGuests} / {Math.max(1, maxGuests)} max
        </span>
      </div>

      <div className="mt-3 space-y-4 rounded-3xl border border-border bg-card px-4 py-4">
        <div className="flex items-center justify-between gap-3">
          <div>
            <p className="text-[15px] font-bold text-foreground">Adult (18+)</p>
            <p className="text-[13px] text-muted-foreground">
              {isFreeListing
                ? formatPrice(0, language)
                : formatPriceEach(listing.price, language)}
            </p>
          </div>

          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={onDecreaseAdults}
              disabled={safeAdults <= 0 || totalGuests <= 1 || isSessionSoldOut}
              aria-label="Decrease adults"
              className="flex h-9 w-9 items-center justify-center rounded-full bg-secondary text-foreground transition hover:bg-border/70 active:scale-95 disabled:opacity-35"
            >
              <Minus size={16} />
            </button>
            <span
              className="min-w-[1.5rem] text-center text-[16px] font-bold tabular-nums text-foreground"
              aria-live="polite"
            >
              {safeAdults}
            </span>
            <button
              type="button"
              onClick={onIncreaseAdults}
              disabled={totalGuests >= maxGuests || isSessionSoldOut}
              aria-label="Increase adults"
              className="flex h-9 w-9 items-center justify-center rounded-full bg-secondary text-foreground transition hover:bg-border/70 active:scale-95 disabled:opacity-35"
            >
              <Plus size={16} />
            </button>
          </div>
        </div>

        <div className="flex items-center justify-between gap-3">
          <div>
            <p className="text-[15px] font-bold text-foreground">
              Youth (8–17)
            </p>
            <p className="text-[13px] text-muted-foreground">
              {listing.youthAllowed
                ? isFreeListing
                  ? formatPrice(0, language)
                  : formatPriceEach(listing.youthPrice, language)
                : (listing.youthNote ?? 'Adults only')}
            </p>
          </div>

          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={onDecreaseYouths}
              disabled={
                !listing.youthAllowed ||
                youths <= 0 ||
                totalGuests <= 1 ||
                isSessionSoldOut
              }
              aria-label="Decrease youth"
              className="flex h-9 w-9 items-center justify-center rounded-full bg-secondary text-foreground transition hover:bg-border/70 active:scale-95 disabled:opacity-35"
            >
              <Minus size={16} />
            </button>
            <span
              className="min-w-[1.5rem] text-center text-[16px] font-bold tabular-nums text-foreground"
              aria-live="polite"
            >
              {youths}
            </span>
            <button
              type="button"
              onClick={onIncreaseYouths}
              disabled={
                !listing.youthAllowed ||
                totalGuests >= maxGuests ||
                isSessionSoldOut
              }
              aria-label="Increase youth"
              className="flex h-9 w-9 items-center justify-center rounded-full bg-secondary text-foreground transition hover:bg-border/70 active:scale-95 disabled:opacity-35"
            >
              <Plus size={16} />
            </button>
          </div>
        </div>
      </div>
    </section>
  );
}
