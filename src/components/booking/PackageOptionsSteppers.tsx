import { useLanguage } from '../../i18n/useLanguage';
import { Minus, Plus } from 'lucide-react';
import type { PricingOption } from '../../../shared/types';
import {
  getTotalOptionSeats,
  type OptionQuantities,
} from '../../utils/bookingOptions';
import { formatPrice } from '../../../shared/utils/format';
import { useBookingTranslation } from '../../i18n/useBookingTranslation';

interface PackageOptionsSteppersProps {
  pricingOptions: readonly PricingOption[];
  quantities: OptionQuantities;
  maxSelectableSeats: number;
  disabled?: boolean;
  compact?: boolean;
  onChangeQuantity: (optionId: string, nextQuantity: number) => void;
}

export function PackageOptionsSteppers({
  pricingOptions,
  quantities,
  maxSelectableSeats,
  disabled = false,
  compact = false,
  onChangeQuantity,
}: PackageOptionsSteppersProps) {
  const language = useLanguage();
  const { t } = useBookingTranslation();
  const totalSeats = getTotalOptionSeats(quantities, pricingOptions);

  return (
    <div
      className={
        compact
          ? 'space-y-3 rounded-3xl border border-border bg-secondary/50 p-4'
          : 'space-y-4 rounded-3xl border border-border bg-card px-4 py-4'
      }
    >
      {pricingOptions.map((option, index) => {
        const qty = Math.max(0, Math.floor(quantities[option.id] ?? 0));
        const seatsPerUnit = Math.max(1, Math.floor(option.seatsPerUnit));
        const canDecrease = !disabled && qty > 0;
        const canIncrease =
          !disabled &&
          maxSelectableSeats >= 1 &&
          totalSeats + seatsPerUnit <= maxSelectableSeats;

        return (
          <div
            key={option.id}
            className={`flex items-center justify-between gap-3 ${
              index > 0 ? 'border-t border-border/70 pt-3' : ''
            }`}
          >
            <div className="min-w-0 flex-1">
              <div className="flex flex-wrap items-center gap-1.5">
                <p
                  className={
                    compact
                      ? 'text-[14px] font-bold text-foreground'
                      : 'text-[15px] font-bold text-foreground'
                  }
                >
                  {option.name}
                </p>
                <span className="rounded-full bg-secondary px-2 py-0.5 text-[10.5px] font-semibold text-muted-foreground">
                  {t('common.seats', { count: seatsPerUnit })}
                </span>
              </div>
              <p
                className={
                  compact
                    ? 'mt-0.5 text-[12px] font-medium text-muted-foreground'
                    : 'mt-0.5 text-[13px] font-medium text-muted-foreground'
                }
              >
                {formatPrice(option.price, language)}
                {option.description?.trim()
                  ? ` · ${option.description.trim()}`
                  : ''}
              </p>
            </div>

            <div className="flex shrink-0 items-center gap-2.5">
              <button
                type="button"
                onClick={() => onChangeQuantity(option.id, qty - 1)}
                disabled={!canDecrease}
                aria-label={t('date.decrease', { name: option.name })}
                className={`flex items-center justify-center rounded-full border border-border bg-background text-foreground transition hover:bg-secondary active:scale-95 disabled:opacity-35 ${
                  compact ? 'h-8 w-8' : 'h-9 w-9'
                }`}
              >
                <Minus size={compact ? 14 : 16} />
              </button>
              <span
                className={`min-w-[1.5rem] text-center font-bold tabular-nums text-foreground ${
                  compact ? 'text-[15px]' : 'text-[16px]'
                }`}
                aria-live="polite"
              >
                {qty}
              </span>
              <button
                type="button"
                onClick={() => onChangeQuantity(option.id, qty + 1)}
                disabled={!canIncrease}
                aria-label={t('date.increase', { name: option.name })}
                className={`flex items-center justify-center rounded-full border border-border bg-background text-foreground transition hover:bg-secondary active:scale-95 disabled:opacity-35 ${
                  compact ? 'h-8 w-8' : 'h-9 w-9'
                }`}
              >
                <Plus size={compact ? 14 : 16} />
              </button>
            </div>
          </div>
        );
      })}
    </div>
  );
}
