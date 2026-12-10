import type { RefObject } from 'react';
import { Link } from 'react-router-dom';
import { Minus, Plus, ShieldAlert, ShieldCheck } from 'lucide-react';
import { formatPrice } from '../../data/listings';
import {
  CANCELLATION_OPTIONS,
  DURATION_OPTIONS,
  derivePriceInfo,
} from '../../utils/listingForm';
import type { ListingFormState } from './useListingFormState';
import type { FormErrors } from '../../utils/listingForm';
type ClearError = (...keys: Array<keyof FormErrors>) => void;

interface ListingPricingSectionProps {
  sectionRef: RefObject<HTMLElement | null>;
  form: ListingFormState;
  clearError: ClearError;
  maxBookedSeats: number;
  paidPublishBlocked?: boolean;
}

export function ListingPricingSection({
  sectionRef,
  form,
  clearError,
  maxBookedSeats,
  paidPublishBlocked = false,
}: ListingPricingSectionProps) {
  const {
    priceStr,
    setPriceStr,
    youthAllowed,
    setYouthAllowed,
    durationHours,
    setDurationHours,
    maxGroupSize,
    setMaxGroupSize,
    cancellationPolicy,
    setCancellationPolicy,
    errors,
  } = form;
  const { isFreeListing, isPaidListing, youthPreviewPrice } =
    derivePriceInfo(priceStr);
  const activePolicyMeta =
    CANCELLATION_OPTIONS.find((opt) => opt.value === cancellationPolicy) ??
    CANCELLATION_OPTIONS[0];
  const minAllowedGroupSize = Math.max(1, maxBookedSeats || 2);

  return (
    <section ref={sectionRef} className="space-y-4">
      <h2 className="gs-title text-[24px] text-foreground">
        Pricing &amp; group size
      </h2>

      <div>
        <div className="flex items-center justify-between gap-2">
          <label
            htmlFor="host-price"
            className="block text-[12px] font-bold uppercase tracking-[0.08em] text-muted-foreground"
          >
            Price per adult (THB) <span className="text-destructive">*</span>
          </label>
          <button
            type="button"
            onClick={() => {
              setPriceStr('0');
              clearError('price', 'promptPayQr');
            }}
            className={`rounded-full border px-2.5 py-0.5 text-[11px] font-bold transition active:scale-95 ${
              isFreeListing
                ? 'border-[var(--ink)] bg-[var(--ink)] text-[var(--ink-foreground)]'
                : 'border-border bg-white text-foreground hover:border-[var(--ink)]/40'
            }`}
          >
            Set Free (฿0)
          </button>
        </div>
        <div className="relative mt-1.5">
          <span className="pointer-events-none absolute left-4 top-1/2 -translate-y-1/2 text-[16px] font-extrabold text-foreground">
            ฿
          </span>
          <input
            id="host-price"
            type="number"
            inputMode="numeric"
            min={0}
            step={50}
            value={priceStr}
            onChange={(e) => {
              setPriceStr(e.target.value);
              const raw = e.target.value.trim();
              const num = raw === '' ? Number.NaN : Number(raw);
              if (!Number.isNaN(num) && num >= 0) {
                clearError(
                  ...(Math.round(num) === 0
                    ? (['price', 'promptPayQr'] as const)
                    : (['price'] as const)),
                );
              }
            }}
            placeholder="0 for free, or 850"
            className={`w-full rounded-2xl border bg-white py-3 pl-9 pr-4 text-[16px] font-bold text-foreground focus:outline-none disabled:cursor-not-allowed disabled:bg-secondary disabled:text-muted-foreground ${
              errors.price
                ? 'border-destructive focus:border-destructive'
                : 'border-border focus:border-ink'
            }`}
          />
        </div>

        {isFreeListing && (
          <p className="mt-1.5 inline-flex items-center gap-1.5 rounded-full bg-emerald-50 px-3 py-1 text-[12px] font-bold text-emerald-700">
            <ShieldCheck size={13} />
            <span>Free · auto-confirms without PromptPay</span>
          </p>
        )}

        {paidPublishBlocked && (
          <div className="mt-2 flex items-start gap-2 rounded-2xl border border-amber-300/80 bg-amber-50 px-3 py-2 text-[12px] font-medium leading-snug text-amber-950">
            <ShieldAlert size={14} className="mt-0.5 shrink-0 text-amber-700" />
            <span>
              Paid workshops require Host Verification before publishing. You
              can save as a draft, set ฿0 to publish free now, or{' '}
              <Link
                to="/host/verify"
                className="font-bold underline underline-offset-2 hover:opacity-80"
              >
                verify your Studio
              </Link>
              .
            </span>
          </div>
        )}

        {errors.price && (
          <p className="mt-1.5 text-[12px] font-semibold text-destructive">
            {errors.price}
          </p>
        )}
      </div>

      <div className="flex items-center justify-between gap-3 rounded-3xl border border-border bg-secondary/50 px-4 py-3.5">
        <div className="min-w-0">
          <p className="text-[13px] font-bold text-foreground">
            {isFreeListing
              ? 'Allow Youth (8–17)'
              : 'Allow Youth (8–17) at 50% off'}
          </p>
          <p className="mt-0.5 text-[12px] text-muted-foreground">
            {youthAllowed
              ? isFreeListing
                ? 'Youth ticket: Free for ages 8–17'
                : isPaidListing
                  ? `Youth ticket: ${formatPrice(youthPreviewPrice)} per guest`
                  : 'Set an adult price to calculate youth ticket'
              : 'Adults only (18+)'}
          </p>
        </div>
        <button
          type="button"
          role="switch"
          aria-checked={youthAllowed}
          aria-label="Allow Youth ages 8 to 17"
          onClick={() => setYouthAllowed((v) => !v)}
          className={`relative inline-flex h-7 w-12 shrink-0 items-center rounded-full transition-colors ${
            youthAllowed ? 'bg-brand' : 'bg-border'
          }`}
        >
          <span
            className={`inline-block h-5 w-5 rounded-full bg-white shadow-sm transition-transform ${
              youthAllowed ? 'translate-x-6' : 'translate-x-1'
            }`}
          />
        </button>
      </div>

      <div>
        <span className="block text-[12px] font-bold uppercase tracking-[0.08em] text-muted-foreground">
          Duration
        </span>
        <div className="mt-2 flex flex-wrap gap-2">
          {DURATION_OPTIONS.map((opt) => {
            const active = durationHours === opt.hours;
            return (
              <button
                key={opt.hours}
                type="button"
                onClick={() => setDurationHours(opt.hours)}
                aria-pressed={active}
                className={`rounded-full border px-3.5 py-2 text-[13px] font-bold transition active:scale-95 ${
                  active
                    ? 'border-[var(--ink)] bg-[var(--ink)] text-[var(--ink-foreground)] shadow-xs'
                    : 'border-border bg-white text-foreground hover:border-[var(--ink)]/40'
                }`}
              >
                {opt.label}
              </button>
            );
          })}
        </div>
      </div>

      <div className="flex items-center justify-between rounded-3xl border border-border bg-card px-4 py-3">
        <div>
          <p className="text-[13px] font-bold text-foreground">
            Max group size
          </p>
          <p className="text-[12px] text-muted-foreground">
            {maxBookedSeats > 0
              ? `Min ${maxBookedSeats} (booked seats) · up to 30`
              : 'Guests per session (2–30)'}
          </p>
        </div>
        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={() =>
              setMaxGroupSize((n) => Math.max(minAllowedGroupSize, n - 1))
            }
            disabled={maxGroupSize <= minAllowedGroupSize}
            aria-label="Decrease max group size"
            className="flex h-9 w-9 items-center justify-center rounded-full border border-border bg-secondary text-foreground transition hover:bg-border/70 active:scale-95 disabled:opacity-40"
          >
            <Minus size={15} />
          </button>
          <span className="min-w-[2rem] text-center text-[16px] font-extrabold text-foreground">
            {maxGroupSize}
          </span>
          <button
            type="button"
            onClick={() => setMaxGroupSize((n) => Math.min(30, n + 1))}
            disabled={maxGroupSize >= 30}
            aria-label="Increase max group size"
            className="flex h-9 w-9 items-center justify-center rounded-full border border-ink bg-ink text-ink-foreground transition hover:opacity-90 active:scale-95 disabled:opacity-40"
          >
            <Plus size={15} />
          </button>
        </div>
      </div>

      <div>
        <span className="block text-[12px] font-bold uppercase tracking-[0.08em] text-muted-foreground">
          Cancellation Policy
        </span>
        <div
          className="mt-2 grid grid-cols-2 gap-2"
          role="radiogroup"
          aria-label="Cancellation Policy"
        >
          {CANCELLATION_OPTIONS.map((opt) => {
            const active = cancellationPolicy === opt.value;
            return (
              <button
                key={opt.value}
                type="button"
                role="radio"
                aria-checked={active}
                onClick={() => setCancellationPolicy(opt.value)}
                className={`rounded-2xl border px-3 py-2.5 text-center text-[12px] font-bold transition active:scale-95 ${
                  active
                    ? 'border-[var(--ink)] bg-[var(--ink)] text-[var(--ink-foreground)] shadow-xs'
                    : 'border-border bg-white text-foreground hover:border-[var(--ink)]/40'
                }`}
              >
                {opt.label}
              </button>
            );
          })}
        </div>
        <p className="mt-1.5 text-[12px] text-muted-foreground">
          {activePolicyMeta.helper}
        </p>
      </div>
    </section>
  );
}
