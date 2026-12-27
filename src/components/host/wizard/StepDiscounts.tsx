import { useSelector } from '@tanstack/react-form';
import { formatPrice } from '../../../../shared/utils/format';
import { useHostListingTranslation } from '../../../i18n/useHostListingTranslation';
import { useLanguage } from '../../../i18n/useLanguage';
import { MAX_PRICE_THB, derivePriceInfo } from '../../../utils/listingForm';
import {
  clearListingErrors,
  fieldError,
  type ListingFormApi,
} from '../useListingForm';

export interface StepDiscountsProps {
  form: ListingFormApi;
}

export function StepDiscounts({ form }: StepDiscountsProps) {
  const { t } = useHostListingTranslation();
  const language = useLanguage();
  const priceStr = useSelector(form.store, (state) => state.values.priceStr);
  const { parsedPrice, isPaidListing } = derivePriceInfo(priceStr);
  const basePrice = isPaidListing ? Math.round(parsedPrice) : 0;

  return (
    <section
      aria-label={t('wizard.discounts.title')}
      className="flex flex-col gap-5"
    >
      <div className="rounded-xl bg-secondary px-3.5 py-3">
        <h2 className="gs-title text-[24px] text-foreground">
          {t('wizard.discounts.title')}
        </h2>
        <p className="mt-1 text-[12px] leading-relaxed text-muted-foreground">
          {t('wizard.discounts.subtitle')}
        </p>
      </div>

      <form.Field name="earlyBirdPercentStr">
        {(field) => {
          const error = fieldError(field.state.meta.errors);
          const raw = field.state.value ?? '';
          const pct = Number(raw.trim());
          const hasValidPct =
            raw.trim() !== '' && Number.isInteger(pct) && pct >= 1 && pct <= 99;
          const discountedPrice =
            hasValidPct && basePrice > 0
              ? Math.max(0, Math.round(basePrice * (1 - pct / 100)))
              : null;

          return (
            <div className="space-y-2">
              <label
                htmlFor="host-early-bird"
                className="block text-[13px] font-semibold text-foreground"
              >
                {t('wizard.discounts.earlyBirdTitle')}
              </label>

              <div
                className={`flex min-h-[52px] items-center gap-2 rounded-xl border bg-card px-3.5 transition focus-within:border-ink ${
                  error ? 'border-destructive' : 'border-border'
                }`}
              >
                <input
                  id="host-early-bird"
                  type="number"
                  inputMode="numeric"
                  min={1}
                  max={99}
                  step={1}
                  value={raw}
                  placeholder={t('wizard.discounts.earlyBirdPlaceholder')}
                  onChange={(e) => {
                    field.handleChange(e.target.value);
                    clearListingErrors(form, 'earlyBirdPercentStr');
                  }}
                  onBlur={field.handleBlur}
                  aria-invalid={Boolean(error)}
                  className="min-w-0 flex-1 bg-transparent text-[16px] font-bold text-foreground outline-none placeholder:font-normal placeholder:text-muted-foreground"
                />
                <span className="text-[12px] font-bold text-muted-foreground">
                  %
                </span>
              </div>

              <p className="text-[12px] text-muted-foreground">
                {t('wizard.discounts.earlyBirdHint')}
              </p>

              {discountedPrice !== null && (
                <p className="inline-flex rounded-full bg-success/15 px-2.5 py-1 text-[12px] font-semibold text-success-foreground">
                  {formatPrice(discountedPrice, language)} ({pct}% off)
                </p>
              )}

              {error && (
                <p
                  data-field-error
                  className="text-[12px] font-semibold text-destructive"
                >
                  {error}
                </p>
              )}
            </div>
          );
        }}
      </form.Field>

      <form.Field name="duoPriceStr">
        {(field) => {
          const error = fieldError(field.state.meta.errors);
          const raw = field.state.value ?? '';
          const duoInfo = derivePriceInfo(raw);
          const duoTotal =
            raw.trim() !== '' && duoInfo.isPriceValid
              ? Math.round(duoInfo.parsedPrice)
              : null;
          const regularTwo = basePrice * 2;
          const savings =
            duoTotal !== null && regularTwo > 0 && duoTotal < regularTwo
              ? regularTwo - duoTotal
              : 0;

          return (
            <div className="space-y-2">
              <label
                htmlFor="host-duo-price"
                className="block text-[13px] font-semibold text-foreground"
              >
                {t('wizard.discounts.duoTitle')}
              </label>

              <div
                className={`flex min-h-[52px] items-center gap-2 rounded-xl border bg-card px-3.5 transition focus-within:border-ink ${
                  error ? 'border-destructive' : 'border-border'
                }`}
              >
                <span
                  aria-hidden="true"
                  className="text-[16px] font-bold text-muted-foreground"
                >
                  ฿
                </span>
                <input
                  id="host-duo-price"
                  type="number"
                  inputMode="numeric"
                  min={0}
                  max={MAX_PRICE_THB}
                  step={1}
                  value={raw}
                  placeholder={t('wizard.discounts.duoPlaceholder')}
                  onChange={(e) => {
                    field.handleChange(e.target.value);
                    clearListingErrors(form, 'duoPriceStr');
                  }}
                  onBlur={field.handleBlur}
                  aria-invalid={Boolean(error)}
                  className="min-w-0 flex-1 bg-transparent text-[16px] font-bold text-foreground outline-none placeholder:font-normal placeholder:text-muted-foreground"
                />
                <span className="text-[12px] font-bold text-muted-foreground">
                  {t('wizard.pricing.thbUnit')}
                </span>
              </div>

              <p className="text-[12px] text-muted-foreground">
                {t('wizard.discounts.duoHint')}
              </p>

              {savings > 0 && duoTotal !== null && (
                <p className="inline-flex rounded-full bg-success/15 px-2.5 py-1 text-[12px] font-semibold text-success-foreground">
                  {formatPrice(duoTotal, language)} · −
                  {formatPrice(savings, language)}
                </p>
              )}

              {error && (
                <p
                  data-field-error
                  className="text-[12px] font-semibold text-destructive"
                >
                  {error}
                </p>
              )}
            </div>
          );
        }}
      </form.Field>

      <p className="text-[12px] text-muted-foreground">
        {t('wizard.discounts.optionalNote')}
      </p>
    </section>
  );
}
