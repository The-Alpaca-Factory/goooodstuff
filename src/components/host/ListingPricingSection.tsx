import { useLanguage } from '../../i18n/useLanguage';
import type { RefObject } from 'react';
import { useSelector } from '@tanstack/react-form';
import {
  Lock,
  Minus,
  Plus,
  ShieldAlert,
  ShieldCheck,
  Trash2,
} from 'lucide-react';
import type { StudioVerificationStatus } from '../../../shared/types';
import {
  formatFreeWithZero,
  formatFromFree,
  formatFromPrice,
} from '../../../shared/utils/format';
import {
  MAX_OPTION_SEATS,
  MAX_PRICING_OPTIONS,
  MIN_OPTION_SEATS,
  createEmptyPricingOptionDraft,
  derivePriceInfo,
  deriveWizardPricingSummary,
  type PricingMode,
  type PricingOptionDraft,
} from '../../utils/listingForm';
import {
  clearListingErrors,
  fieldError,
  type ListingFormApi,
} from './useListingForm';
import { useHostListingTranslation } from '../../i18n/useHostListingTranslation';

interface ListingPricingSectionProps {
  sectionRef: RefObject<HTMLElement | null>;
  priceInputRef: RefObject<HTMLInputElement | null>;
  form: ListingFormApi;
  studioVerificationStatus: StudioVerificationStatus;
  isPublished?: boolean;
  isSubmitting: boolean;
  isUploading: boolean;
  onSaveDraftAndVerify: () => void | Promise<void>;
}

function guidanceKey(status: StudioVerificationStatus) {
  if (status === 'pending') return 'price.pendingGuidance';
  if (status === 'rejected') return 'price.rejectedGuidance';
  return 'price.unverifiedGuidance';
}

export function ListingPricingSection({
  sectionRef,
  priceInputRef,
  form,
  studioVerificationStatus,
  isPublished = false,
  isSubmitting,
  isUploading,
  onSaveDraftAndVerify,
}: ListingPricingSectionProps) {
  const language = useLanguage();
  const { t } = useHostListingTranslation();
  const pricingMode = useSelector(
    form.store,
    (state) => state.values.pricingMode,
  );
  const priceStr = useSelector(form.store, (state) => state.values.priceStr);
  const pricingOptions = useSelector(
    form.store,
    (state) => state.values.pricingOptions,
  );
  const { isFreeListing, isPaidListing } = derivePriceInfo(priceStr);
  const summary = deriveWizardPricingSummary({
    pricingMode,
    priceStr,
    pricingOptions,
  });
  const isStudioApproved = studioVerificationStatus === 'approved';

  const switchPricingMode = (nextMode: PricingMode) => {
    if (nextMode === pricingMode) return;
    form.setFieldValue('pricingMode', nextMode, { dontValidate: true });
    if (nextMode === 'packages') {
      if (pricingOptions.length === 0) {
        const seedPrice =
          isStudioApproved && derivePriceInfo(priceStr).isPriceValid
            ? String(Math.round(derivePriceInfo(priceStr).parsedPrice))
            : '0';
        form.setFieldValue(
          'pricingOptions',
          [createEmptyPricingOptionDraft({ priceStr: seedPrice })],
          { dontValidate: true },
        );
      }
      clearListingErrors(form, 'priceStr');
    } else {
      clearListingErrors(form, 'pricingOptions');
    }
  };

  return (
    <section ref={sectionRef} className="space-y-4">
      <div className="flex items-center justify-between gap-2">
        <h2 className="gs-title text-[24px] text-foreground">
          {t('price.title')}
        </h2>
        {pricingMode === 'packages' && (
          <span className="rounded-full bg-secondary px-2.5 py-1 text-[11px] font-bold text-foreground">
            {summary.isPaidListing
              ? summary.minPrice === 0
                ? formatFromFree(language)
                : formatFromPrice(summary.minPrice, language)
              : formatFreeWithZero(language)}
          </span>
        )}
      </div>

      <form.Field name="pricingMode">
        {(modeField) => (
          <div
            role="radiogroup"
            aria-label={t('price.mode')}
            className="grid grid-cols-2 gap-1.5 rounded-2xl bg-secondary p-1"
          >
            {(
              [
                { value: 'single', label: 'price.single' },
                { value: 'packages', label: 'price.packages' },
              ] as const
            ).map((option) => {
              const active = modeField.state.value === option.value;
              return (
                <button
                  key={option.value}
                  type="button"
                  role="radio"
                  aria-checked={active}
                  onClick={() => switchPricingMode(option.value)}
                  className={`rounded-xl px-3 py-2 text-[12px] font-bold transition active:scale-[0.98] ${
                    active
                      ? 'bg-[var(--ink)] text-[var(--ink-foreground)] shadow-xs'
                      : 'text-muted-foreground hover:text-foreground'
                  }`}
                >
                  {t(option.label)}
                </button>
              );
            })}
          </div>
        )}
      </form.Field>

      {/* Keep both fields mounted so TanStack Form preserves values & errors when toggling modes */}
      <div
        hidden={pricingMode !== 'single'}
        aria-hidden={pricingMode !== 'single'}
      >
        <form.Field name="priceStr">
          {(field) => {
            const error = fieldError(field.state.meta.errors);
            return (
              <div>
                <div className="flex items-center justify-between gap-2">
                  <label
                    htmlFor="host-price"
                    className="block text-[12px] font-bold uppercase tracking-[0.08em] text-muted-foreground"
                  >
                    {t('price.perGuest')}{' '}
                    <span className="text-destructive">*</span>
                  </label>
                  {isStudioApproved ? (
                    <button
                      type="button"
                      onClick={() => {
                        field.setValue('0', { dontValidate: true });
                        clearListingErrors(form, 'priceStr', 'promptPayQr');
                      }}
                      className={`rounded-full border px-2.5 py-0.5 text-[11px] font-bold transition active:scale-95 ${
                        isFreeListing
                          ? 'border-[var(--ink)] bg-[var(--ink)] text-[var(--ink-foreground)]'
                          : 'border-border bg-card text-foreground hover:border-[var(--ink)]/40'
                      }`}
                    >
                      {t('price.setFree')}
                    </button>
                  ) : isPaidListing ? (
                    <button
                      type="button"
                      onClick={() => {
                        field.setValue('0', { dontValidate: true });
                        clearListingErrors(form, 'priceStr', 'promptPayQr');
                      }}
                      className="rounded-full border border-border bg-card px-2.5 py-0.5 text-[11px] font-bold text-foreground transition hover:border-[var(--ink)]/40 active:scale-95"
                    >
                      {t('price.switchFree')}
                    </button>
                  ) : (
                    <span className="inline-flex items-center gap-1 rounded-full bg-secondary px-2.5 py-0.5 text-[11px] font-bold text-muted-foreground">
                      <Lock size={11} aria-hidden="true" />
                      <span>{t('price.locked')}</span>
                    </span>
                  )}
                </div>

                <div className="relative mt-1.5">
                  <span className="pointer-events-none absolute left-4 top-1/2 -translate-y-1/2 text-[16px] font-extrabold text-foreground">
                    ฿
                  </span>
                  <input
                    ref={priceInputRef}
                    id="host-price"
                    type="number"
                    inputMode="numeric"
                    min={0}
                    step={50}
                    disabled={!isStudioApproved}
                    value={field.state.value}
                    onChange={(e) => {
                      field.setValue(e.target.value, { dontValidate: true });
                      const raw = e.target.value.trim();
                      const num = raw === '' ? Number.NaN : Number(raw);
                      if (!Number.isNaN(num) && num >= 0) {
                        clearListingErrors(
                          form,
                          ...(Math.round(num) === 0
                            ? (['priceStr', 'promptPayQr'] as const)
                            : (['priceStr'] as const)),
                        );
                      }
                    }}
                    placeholder={t('price.placeholder')}
                    aria-invalid={Boolean(error)}
                    className={`h-13 w-full rounded-2xl border bg-card pl-9 pr-4 text-[16px] font-bold text-foreground focus:outline-none disabled:cursor-not-allowed disabled:bg-secondary disabled:text-muted-foreground ${
                      error
                        ? 'border-destructive focus:border-destructive'
                        : 'border-border focus:border-2 focus:border-[var(--ink)]/60'
                    }`}
                  />
                </div>

                {isFreeListing && isStudioApproved && (
                  <p className="mt-2 inline-flex items-center gap-1.5 rounded-full bg-emerald-50 px-3 py-1 text-[12px] font-bold text-emerald-700">
                    <ShieldCheck size={13} aria-hidden="true" />
                    <span>{t('price.freeAuto')}</span>
                  </p>
                )}

                {error && (
                  <p
                    role="alert"
                    className="mt-1.5 text-[12px] font-semibold text-destructive"
                  >
                    {error}
                  </p>
                )}
              </div>
            );
          }}
        </form.Field>
      </div>

      <div
        hidden={pricingMode !== 'packages'}
        aria-hidden={pricingMode !== 'packages'}
      >
        <form.Field name="pricingOptions">
          {(field) => {
            const options = field.state.value;
            const error = fieldError(field.state.meta.errors);
            const hasAnyPaidOption = options.some((opt) => {
              const info = derivePriceInfo(opt.priceStr);
              return info.isPaidListing;
            });

            const updateOptions = (next: PricingOptionDraft[]) => {
              field.setValue(next, { dontValidate: true });
              const stillHasPaid = next.some(
                (opt) => derivePriceInfo(opt.priceStr).isPaidListing,
              );
              clearListingErrors(
                form,
                ...(stillHasPaid
                  ? (['pricingOptions'] as const)
                  : (['pricingOptions', 'promptPayQr'] as const)),
              );
            };

            const updateOption = (
              index: number,
              patch: Partial<PricingOptionDraft>,
            ) => {
              updateOptions(
                options.map((opt, idx) =>
                  idx === index ? { ...opt, ...patch } : opt,
                ),
              );
            };

            const removeOption = (index: number) => {
              if (options.length <= 1) return;
              updateOptions(options.filter((_, idx) => idx !== index));
            };

            const addOption = () => {
              if (options.length >= MAX_PRICING_OPTIONS) return;
              updateOptions([
                ...options,
                createEmptyPricingOptionDraft({ priceStr: '0' }),
              ]);
            };

            return (
              <div className="space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <span className="block text-[12px] font-bold uppercase tracking-[0.08em] text-muted-foreground">
                    {t('price.optionsCount', {
                      count: options.length,
                      max: MAX_PRICING_OPTIONS,
                    })}
                  </span>
                  {!isStudioApproved && hasAnyPaidOption ? (
                    <button
                      type="button"
                      onClick={() =>
                        updateOptions(
                          options.map((opt) => ({ ...opt, priceStr: '0' })),
                        )
                      }
                      className="rounded-full border border-border bg-card px-2.5 py-0.5 text-[11px] font-bold text-foreground transition hover:border-[var(--ink)]/40 active:scale-95"
                    >
                      {t('price.setAllFree')}
                    </button>
                  ) : !isStudioApproved ? (
                    <span className="inline-flex items-center gap-1 rounded-full bg-secondary px-2.5 py-0.5 text-[11px] font-bold text-muted-foreground">
                      <Lock size={11} aria-hidden="true" />
                      <span>{t('price.locked')}</span>
                    </span>
                  ) : null}
                </div>

                <div className="space-y-3">
                  {options.map((opt, idx) => {
                    const priceInfo = derivePriceInfo(opt.priceStr);
                    const rowPaid = priceInfo.isPaidListing;
                    return (
                      <div
                        key={opt.id}
                        className="space-y-2.5 rounded-3xl border border-border bg-card p-3.5"
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-[11px] font-bold uppercase tracking-[0.08em] text-muted-foreground">
                            {t('price.option', { number: idx + 1 })}
                          </span>
                          <div className="flex items-center gap-1.5">
                            {!isStudioApproved && rowPaid && (
                              <button
                                type="button"
                                onClick={() =>
                                  updateOption(idx, { priceStr: '0' })
                                }
                                className="rounded-full border border-border bg-secondary px-2 py-0.5 text-[10.5px] font-bold text-foreground transition hover:bg-border/60"
                              >
                                {t('price.switchZero')}
                              </button>
                            )}
                            {options.length > 1 && (
                              <button
                                type="button"
                                onClick={() => removeOption(idx)}
                                aria-label={t('price.removeOption', {
                                  number: idx + 1,
                                })}
                                className="flex h-7 w-7 items-center justify-center rounded-full text-muted-foreground transition hover:bg-destructive/10 hover:text-destructive"
                              >
                                <Trash2 size={14} />
                              </button>
                            )}
                          </div>
                        </div>

                        <div>
                          <label
                            htmlFor={`host-package-name-${idx}`}
                            className="sr-only"
                          >
                            {t('price.optionName', { number: idx + 1 })}
                          </label>
                          <input
                            id={`host-package-name-${idx}`}
                            type="text"
                            value={opt.name}
                            onChange={(e) =>
                              updateOption(idx, { name: e.target.value })
                            }
                            placeholder={t('price.optionNamePlaceholder')}
                            className="h-11 w-full rounded-2xl border border-border bg-background px-3.5 text-[14px] font-semibold text-foreground placeholder:font-normal placeholder:text-muted-foreground/70 focus:border-2 focus:border-[var(--ink)]/60 focus:outline-none"
                          />
                        </div>

                        <div className="grid grid-cols-2 gap-2.5">
                          <div>
                            <label
                              htmlFor={`host-package-price-${idx}`}
                              className="block text-[10.5px] font-bold uppercase tracking-[0.06em] text-muted-foreground"
                            >
                              {t('price.optionPrice')}
                            </label>
                            <div className="relative mt-1">
                              <span className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-[14px] font-extrabold text-foreground">
                                ฿
                              </span>
                              <input
                                id={`host-package-price-${idx}`}
                                type="number"
                                inputMode="numeric"
                                min={0}
                                step={50}
                                disabled={!isStudioApproved}
                                value={opt.priceStr}
                                onChange={(e) =>
                                  updateOption(idx, {
                                    priceStr: e.target.value,
                                  })
                                }
                                placeholder="0"
                                className="h-11 w-full rounded-2xl border border-border bg-background pl-7 pr-3 text-[14px] font-bold text-foreground focus:border-2 focus:border-[var(--ink)]/60 focus:outline-none disabled:cursor-not-allowed disabled:bg-secondary disabled:text-muted-foreground"
                              />
                            </div>
                          </div>

                          <div>
                            <span className="block text-[10.5px] font-bold uppercase tracking-[0.06em] text-muted-foreground">
                              {t('price.seatsPerUnit')}
                            </span>
                            <div className="mt-1 flex h-11 items-center justify-between rounded-2xl border border-border bg-background px-2">
                              <button
                                type="button"
                                onClick={() =>
                                  updateOption(idx, {
                                    seatsPerUnit: Math.max(
                                      MIN_OPTION_SEATS,
                                      opt.seatsPerUnit - 1,
                                    ),
                                  })
                                }
                                disabled={opt.seatsPerUnit <= MIN_OPTION_SEATS}
                                aria-label={t('price.lessSeats', {
                                  number: idx + 1,
                                })}
                                className="flex h-7 w-7 items-center justify-center rounded-full bg-secondary text-foreground transition hover:bg-border/70 active:scale-95 disabled:opacity-40"
                              >
                                <Minus size={13} />
                              </button>
                              <span className="text-[13px] font-extrabold text-foreground">
                                {opt.seatsPerUnit}
                              </span>
                              <button
                                type="button"
                                onClick={() =>
                                  updateOption(idx, {
                                    seatsPerUnit: Math.min(
                                      MAX_OPTION_SEATS,
                                      opt.seatsPerUnit + 1,
                                    ),
                                  })
                                }
                                disabled={opt.seatsPerUnit >= MAX_OPTION_SEATS}
                                aria-label={t('price.moreSeats', {
                                  number: idx + 1,
                                })}
                                className="flex h-7 w-7 items-center justify-center rounded-full bg-[var(--ink)] text-[var(--ink-foreground)] transition hover:opacity-90 active:scale-95 disabled:opacity-40"
                              >
                                <Plus size={13} />
                              </button>
                            </div>
                          </div>
                        </div>

                        <div>
                          <label
                            htmlFor={`host-package-description-${idx}`}
                            className="sr-only"
                          >
                            {t('price.optionNote', { number: idx + 1 })}
                          </label>
                          <input
                            id={`host-package-description-${idx}`}
                            type="text"
                            value={opt.description}
                            onChange={(e) =>
                              updateOption(idx, { description: e.target.value })
                            }
                            placeholder={t('price.optionNotePlaceholder')}
                            className="h-10 w-full rounded-2xl border border-border bg-background px-3.5 text-[12.5px] text-foreground placeholder:text-muted-foreground/70 focus:border-2 focus:border-[var(--ink)]/60 focus:outline-none"
                          />
                        </div>
                      </div>
                    );
                  })}
                </div>

                {options.length < MAX_PRICING_OPTIONS && (
                  <button
                    type="button"
                    onClick={addOption}
                    className="inline-flex w-full items-center justify-center gap-1.5 rounded-2xl border border-dashed border-border bg-card px-4 py-3 text-[12.5px] font-bold text-foreground transition hover:border-[var(--ink)]/40 hover:bg-secondary/50 active:scale-[0.99]"
                  >
                    <Plus size={15} aria-hidden="true" />
                    <span>{t('price.addOption')}</span>
                  </button>
                )}

                {summary.isFreeListing && isStudioApproved && (
                  <p className="inline-flex items-center gap-1.5 rounded-full bg-emerald-50 px-3 py-1 text-[12px] font-bold text-emerald-700">
                    <ShieldCheck size={13} aria-hidden="true" />
                    <span>{t('price.freeAuto')}</span>
                  </p>
                )}

                {error && (
                  <p
                    role="alert"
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
      </div>

      {!isStudioApproved && (
        <div className="space-y-2.5 rounded-3xl border border-amber-300/80 bg-amber-50 p-3.5 text-amber-950">
          <div className="flex items-start gap-2 text-[12.5px] font-medium leading-snug">
            <ShieldAlert
              size={15}
              className="mt-0.5 shrink-0 text-amber-700"
              aria-hidden="true"
            />
            <span>{t(guidanceKey(studioVerificationStatus))}</span>
          </div>
          <button
            type="button"
            disabled={isSubmitting || isUploading}
            onClick={() => void onSaveDraftAndVerify()}
            className="inline-flex w-full items-center justify-center rounded-2xl border border-[var(--ink)] bg-[var(--ink)] px-4 py-2.5 text-[12px] font-bold text-[var(--ink-foreground)] transition hover:opacity-90 active:scale-[0.98] disabled:opacity-50"
          >
            {isPublished ? t('price.saveVerify') : t('price.saveDraftVerify')}
          </button>
        </div>
      )}
    </section>
  );
}
