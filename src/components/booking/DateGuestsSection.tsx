import { Minus, Plus } from 'lucide-react';
import type { Listing, Session } from '../../types';
import {
  getTotalOptionSeats,
  type OptionQuantities,
} from '../../utils/bookingOptions';
import { isSessionOpen } from '../../utils/bookingSessionSelection';
import { PackageOptionsSteppers } from './PackageOptionsSteppers';

interface DateGuestsSectionProps {
  listing: Listing;
  selectedSession: Session | null;
  people: number;
  maxSelectableSeats: number;
  optionQuantities?: OptionQuantities;
  onChangeOptionQuantity?: (optionId: string, nextQuantity: number) => void;
  onDecrease: () => void;
  onIncrease: () => void;
}

export function DateGuestsSection({
  listing,
  selectedSession,
  people,
  maxSelectableSeats,
  optionQuantities = {},
  onChangeOptionQuantity,
  onDecrease,
  onIncrease,
}: DateGuestsSectionProps) {
  const pricingOptions = listing.pricingOptions ?? [];
  const hasPackages =
    pricingOptions.length > 0 && Boolean(onChangeOptionQuantity);

  if (hasPackages && onChangeOptionQuantity) {
    const totalSeats = getTotalOptionSeats(optionQuantities, pricingOptions);
    const sessionCapacityText = selectedSession
      ? isSessionOpen(selectedSession)
        ? `${totalSeats} / ${selectedSession.remainingSeats} ${
            selectedSession.remainingSeats === 1 ? 'seat' : 'seats'
          } left`
        : 'This session is sold out'
      : `${totalSeats} / ${maxSelectableSeats} max`;

    return (
      <section aria-label="Packages">
        <div className="flex items-baseline justify-between gap-2">
          <h2 className="text-[15px] font-bold text-foreground">
            Package options
          </h2>
          <span className="text-xs font-medium text-muted-foreground">
            {sessionCapacityText}
          </span>
        </div>
        <div className="mt-3">
          <PackageOptionsSteppers
            pricingOptions={pricingOptions}
            quantities={optionQuantities}
            maxSelectableSeats={maxSelectableSeats}
            disabled={maxSelectableSeats < 1}
            onChangeQuantity={onChangeOptionQuantity}
          />
        </div>
      </section>
    );
  }

  return (
    <section aria-label="Participants">
      <h2 className="text-[15px] font-bold text-foreground">Guests</h2>
      <div className="mt-3 flex items-center justify-between rounded-3xl border border-border bg-card px-4 py-4">
        <div>
          <p className="text-[15px] font-bold text-foreground">People</p>
          <p className="mt-0.5 text-[13px] text-muted-foreground">
            {selectedSession
              ? isSessionOpen(selectedSession)
                ? `${selectedSession.remainingSeats} ${
                    selectedSession.remainingSeats === 1 ? 'seat' : 'seats'
                  } left`
                : 'This session is sold out'
              : `Small group · ${listing.groupSizeLabel.toLowerCase()}`}
          </p>
        </div>

        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={onDecrease}
            disabled={people <= 1 || maxSelectableSeats < 1}
            aria-label="Decrease guests"
            className="flex h-9 w-9 items-center justify-center rounded-full border border-border bg-background text-foreground transition hover:bg-secondary active:scale-95 disabled:opacity-35"
          >
            <Minus size={16} />
          </button>
          <span
            className="min-w-[1.5rem] text-center text-[16px] font-bold tabular-nums text-foreground"
            aria-live="polite"
          >
            {people}
          </span>
          <button
            type="button"
            onClick={onIncrease}
            disabled={people >= maxSelectableSeats || maxSelectableSeats < 1}
            aria-label="Increase guests"
            className="flex h-9 w-9 items-center justify-center rounded-full border border-border bg-background text-foreground transition hover:bg-secondary active:scale-95 disabled:opacity-35"
          >
            <Plus size={16} />
          </button>
        </div>
      </div>
    </section>
  );
}
