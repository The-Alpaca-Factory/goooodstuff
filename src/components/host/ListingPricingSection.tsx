import type { RefObject } from 'react';
import { useSelector } from '@tanstack/react-form';
import { Lock, ShieldAlert, ShieldCheck } from 'lucide-react';
import type { StudioVerificationStatus } from '../../types';
import { derivePriceInfo } from '../../utils/listingForm';
import {
  clearListingErrors,
  fieldError,
  type ListingFormApi,
} from './useListingForm';

interface ListingPricingSectionProps {
  sectionRef: RefObject<HTMLElement | null>;
  priceInputRef: RefObject<HTMLInputElement | null>;
  form: ListingFormApi;
  studioVerificationStatus: StudioVerificationStatus;
  isPublished?: boolean;
  isSubmitting: boolean;
  onSaveDraftAndVerify: () => void | Promise<void>;
}

function getUnverifiedGuidance(status: StudioVerificationStatus): string {
  if (status === 'pending') {
    return 'Host Verification is pending review — ticket price is locked at Free (฿0) until approved.';
  }
  if (status === 'rejected') {
    return 'Host Verification needs updates — ticket price is locked at Free (฿0) until approved.';
  }
  return 'Your Studio is not verified yet — ticket price is locked at Free (฿0). Verify once to charge for workshops.';
}

export function ListingPricingSection({
  sectionRef,
  priceInputRef,
  form,
  studioVerificationStatus,
  isPublished = false,
  isSubmitting,
  onSaveDraftAndVerify,
}: ListingPricingSectionProps) {
  const priceStr = useSelector(form.store, (state) => state.values.priceStr);
  const { isFreeListing, isPaidListing } = derivePriceInfo(priceStr);
  const isStudioApproved = studioVerificationStatus === 'approved';

  return (
    <section ref={sectionRef} className="space-y-4">
      <h2 className="gs-title text-[24px] text-foreground">Price</h2>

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
                  Price per guest (THB){' '}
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
                    Set Free (฿0)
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
                    Switch to Free (฿0)
                  </button>
                ) : (
                  <span className="inline-flex items-center gap-1 rounded-full bg-secondary px-2.5 py-0.5 text-[11px] font-bold text-muted-foreground">
                    <Lock size={11} aria-hidden="true" />
                    <span>Locked at ฿0</span>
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
                  placeholder="0 for free, or 850"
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
                  <span>Free · auto-confirms without PromptPay</span>
                </p>
              )}

              {!isStudioApproved && (
                <div className="mt-3 space-y-2.5 rounded-3xl border border-amber-300/80 bg-amber-50 p-3.5 text-amber-950">
                  <div className="flex items-start gap-2 text-[12.5px] font-medium leading-snug">
                    <ShieldAlert
                      size={15}
                      className="mt-0.5 shrink-0 text-amber-700"
                      aria-hidden="true"
                    />
                    <span>
                      {getUnverifiedGuidance(studioVerificationStatus)}
                    </span>
                  </div>
                  <button
                    type="button"
                    disabled={isSubmitting}
                    onClick={() => void onSaveDraftAndVerify()}
                    className="inline-flex w-full items-center justify-center rounded-2xl border border-[var(--ink)] bg-[var(--ink)] px-4 py-2.5 text-[12px] font-bold text-[var(--ink-foreground)] transition hover:opacity-90 active:scale-[0.98] disabled:opacity-50"
                  >
                    {isPublished
                      ? 'Save & verify Studio'
                      : 'Save draft & verify Studio'}
                  </button>
                </div>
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
    </section>
  );
}
