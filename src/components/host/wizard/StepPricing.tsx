import type { RefObject } from 'react';
import { useSelector } from '@tanstack/react-form';
import { Minus, Plus } from 'lucide-react';
import type { StudioVerificationStatus } from '../../../../shared/types';
import { useHostListingTranslation } from '../../../i18n/useHostListingTranslation';
import {
  MAX_CAPACITY,
  MAX_PRICE_THB,
  MIN_CAPACITY,
  derivePriceInfo,
  type WizardPricingStyle,
} from '../../../utils/listingForm';
import {
  clearListingErrors,
  fieldError,
  type ListingFormApi,
} from '../useListingForm';

export interface StepPricingProps {
  form: ListingFormApi;
  priceInputRef?: RefObject<HTMLInputElement | null>;
  studioVerificationStatus?: StudioVerificationStatus;
  maxBookedSeats?: number;
  isPublished?: boolean;
  isSubmitting?: boolean;
  isUploading?: boolean;
  onSaveDraftAndVerify?: () => void;
}

export function StepPricing({
  form,
  priceInputRef,
  studioVerificationStatus,
  maxBookedSeats = 0,
  isPublished = false,
  isSubmitting = false,
  isUploading = false,
  onSaveDraftAndVerify,
}: StepPricingProps) {
  const { t } = useHostListingTranslation();
  const pricingStyle = useSelector(
    form.store,
    (state) => state.values.pricingStyle ?? 'per_guest',
  );
  const priceStr = useSelector(form.store, (state) => state.values.priceStr);
  const { isPaidListing } = derivePriceInfo(priceStr);
  const minCapacity = Math.max(MIN_CAPACITY, maxBookedSeats);
  const showUnverifiedNotice =
    studioVerificationStatus !== undefined &&
    studioVerificationStatus !== 'approved' &&
    isPaidListing;

  const setPricingStyle = (next: WizardPricingStyle) => {
    form.setFieldValue('pricingStyle', next, { dontValidate: true });
    form.setFieldValue('pricingMode', 'single', { dontValidate: true });
  };

  return (
    <section
      aria-label={t('wizard.pricing.title')}
      className="flex flex-col gap-5"
    >
      <div className="rounded-xl bg-secondary px-3.5 py-3">
        <h2 className="gs-title text-[24px] text-foreground">
          {t('wizard.pricing.title')}
        </h2>
        <p className="mt-1 text-[12px] leading-relaxed text-muted-foreground">
          {t('wizard.pricing.subtitle')}
        </p>
      </div>

      <div
        role="tablist"
        aria-label={t('price.mode')}
        className="flex h-[52px] w-full items-center gap-1 rounded-full border border-border bg-card p-1"
      >
        {(
          [
            ['per_guest', t('wizard.pricing.perGuest')],
            ['private_group', t('wizard.pricing.privateGroup')],
          ] as const
        ).map(([style, label]) => {
          const active = pricingStyle === style;
          return (
            <button
              key={style}
              type="button"
              role="tab"
              aria-selected={active}
              onClick={() => setPricingStyle(style)}
              className={`flex h-11 flex-1 cursor-pointer items-center justify-center rounded-full text-[14px] font-semibold transition ${
                active
                  ? 'bg-ink text-ink-foreground'
                  : 'text-muted-foreground hover:text-foreground'
              }`}
            >
              {label}
            </button>
          );
        })}
      </div>

      <form.Field name="priceStr">
        {(field) => {
          const error = fieldError(field.state.meta.errors);
          return (
            <div className="space-y-2">
              <div className="flex items-center justify-between gap-2">
                <label
                  htmlFor="host-price"
                  className="text-[13px] font-semibold text-foreground"
                >
                  {pricingStyle === 'private_group'
                    ? t('wizard.pricing.pricePrivateGroupLabel')
                    : t('wizard.pricing.pricePerGuestLabel')}
                </label>
                {field.state.value !== '0' && (
                  <button
                    type="button"
                    onClick={() => {
                      field.setValue('0', { dontValidate: true });
                      clearListingErrors(form, 'priceStr');
                    }}
                    className="cursor-pointer rounded-full bg-secondary px-2.5 py-1 text-[11px] font-semibold text-foreground transition hover:bg-border/70"
                  >
                    {t('wizard.pricing.freeOption')}
                  </button>
                )}
              </div>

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
                  id="host-price"
                  ref={priceInputRef}
                  type="number"
                  inputMode="numeric"
                  min={0}
                  max={MAX_PRICE_THB}
                  step={1}
                  value={field.state.value}
                  placeholder={t('wizard.pricing.pricePlaceholder')}
                  onChange={(e) => {
                    field.handleChange(e.target.value);
                    clearListingErrors(form, 'priceStr');
                  }}
                  onBlur={field.handleBlur}
                  aria-invalid={Boolean(error)}
                  className="min-w-0 flex-1 bg-transparent text-[16px] font-bold text-foreground outline-none placeholder:font-normal placeholder:text-muted-foreground"
                />
                <span className="text-[12px] font-bold text-muted-foreground">
                  {t('wizard.pricing.thbUnit')}
                </span>
              </div>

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

      {showUnverifiedNotice && (
        <div className="space-y-2 rounded-xl border border-border bg-secondary px-3.5 py-3 text-[12px] text-foreground">
          <p className="leading-relaxed text-muted-foreground">
            {studioVerificationStatus === 'pending'
              ? t('price.pendingGuidance')
              : studioVerificationStatus === 'rejected'
                ? t('price.rejectedGuidance')
                : t('price.unverifiedGuidance')}
          </p>
          {onSaveDraftAndVerify && (
            <button
              type="button"
              disabled={isSubmitting || isUploading}
              onClick={onSaveDraftAndVerify}
              className="inline-flex cursor-pointer items-center rounded-full bg-ink px-3.5 py-1.5 text-[12px] font-bold text-ink-foreground transition hover:opacity-95 disabled:opacity-45"
            >
              {isPublished ? t('price.saveVerify') : t('price.saveDraftVerify')}
            </button>
          )}
        </div>
      )}

      <form.Field name="maxGroupSize">
        {(field) => {
          const error = fieldError(field.state.meta.errors);
          const value = field.state.value;
          const setCapacity = (next: number) => {
            const clamped = Math.min(MAX_CAPACITY, Math.max(minCapacity, next));
            field.handleChange(clamped);
            clearListingErrors(form, 'maxGroupSize');
          };

          return (
            <div className="space-y-2">
              <label
                htmlFor="host-max-guests"
                className="block text-[13px] font-semibold text-foreground"
              >
                {t('wizard.pricing.maxGuestsLabel')}
              </label>

              <div
                className={`flex min-h-[52px] items-center gap-2 rounded-xl border bg-card px-2.5 transition focus-within:border-ink ${
                  error ? 'border-destructive' : 'border-border'
                }`}
              >
                <button
                  type="button"
                  aria-label={t('schedule.lessCapacity')}
                  disabled={value <= minCapacity}
                  onClick={() => setCapacity(value - 1)}
                  className="flex h-9 w-9 shrink-0 cursor-pointer items-center justify-center rounded-lg bg-secondary text-foreground transition hover:bg-border/70 active:scale-95 disabled:pointer-events-none disabled:opacity-40"
                >
                  <Minus size={16} aria-hidden="true" />
                </button>

                <input
                  id="host-max-guests"
                  type="number"
                  inputMode="numeric"
                  min={minCapacity}
                  max={MAX_CAPACITY}
                  value={value}
                  onChange={(e) => {
                    const parsed = Number(e.target.value);
                    if (Number.isFinite(parsed)) {
                      field.handleChange(Math.round(parsed));
                      clearListingErrors(form, 'maxGroupSize');
                    }
                  }}
                  onBlur={() => setCapacity(value)}
                  aria-invalid={Boolean(error)}
                  className="min-w-0 flex-1 bg-transparent text-center text-[16px] font-bold text-foreground outline-none"
                />

                <span className="text-[12px] font-bold text-muted-foreground">
                  {t('wizard.pricing.guestsUnit')}
                </span>

                <button
                  type="button"
                  aria-label={t('schedule.moreCapacity')}
                  disabled={value >= MAX_CAPACITY}
                  onClick={() => setCapacity(value + 1)}
                  className="flex h-9 w-9 shrink-0 cursor-pointer items-center justify-center rounded-lg bg-secondary text-foreground transition hover:bg-border/70 active:scale-95 disabled:pointer-events-none disabled:opacity-40"
                >
                  <Plus size={16} aria-hidden="true" />
                </button>
              </div>

              {maxBookedSeats > 0 && (
                <p className="text-[12px] text-muted-foreground">
                  {t('schedule.capacityMin', {
                    min: minCapacity,
                    max: MAX_CAPACITY,
                  })}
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

      <div className="space-y-1.5 rounded-xl border border-success/40 bg-success/10 px-4 py-3.5">
        <div className="flex items-center gap-2">
          <span className="rounded-full bg-success/20 px-2 py-0.5 text-[11px] font-bold text-success-foreground">
            {t('wizard.pricing.betaBadge')}
          </span>
          <p className="text-[14px] font-semibold text-foreground">
            {t('wizard.pricing.betaTitle')}
          </p>
        </div>
        <p className="text-[13px] leading-[19px] text-muted-foreground">
          {t('wizard.pricing.betaBody')}
        </p>
      </div>
    </section>
  );
}
