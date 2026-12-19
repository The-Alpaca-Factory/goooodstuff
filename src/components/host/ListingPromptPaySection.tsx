import type { RefObject } from 'react';
import { useSelector } from '@tanstack/react-form';
import {
  Calendar,
  Clock,
  Image as ImageIcon,
  MapPin,
  ShieldCheck,
  Users,
} from 'lucide-react';
import type { StudioRow } from '../../lib/supabase';
import { formatPrice } from '../../utils/format';
import {
  CANCELLATION_OPTIONS,
  derivePriceInfo,
  hasStudioDefaultLocation,
  normalizeListingCategories,
} from '../../utils/listingForm';
import { parseCustomCategories } from '../../utils/personalization';
import { formatDurationHoursLabel } from '../../utils/scheduleGenerator';
import { getSafeGoogleMapsUrl } from '../../utils/studioProfile';
import { PromptPayQrUploader } from './PromptPayQrUploader';
import {
  clearListingErrors,
  fieldError,
  type ListingFormApi,
} from './useListingForm';

interface ListingPromptPaySectionProps {
  sectionRef: RefObject<HTMLElement | null>;
  form: ListingFormApi;
  activeStudio: StudioRow | null | undefined;
}

export function ListingPromptPaySection({
  sectionRef,
  form,
  activeStudio,
}: ListingPromptPaySectionProps) {
  const values = useSelector(form.store, (state) => state.values);
  const { parsedPrice, isFreeListing, isPaidListing } = derivePriceInfo(
    values.priceStr,
  );
  const roundedPrice = isPaidListing ? Math.round(parsedPrice) : 0;

  const studioName = activeStudio?.name?.trim() || 'Your Studio';
  const studioHasDefault = hasStudioDefaultLocation(activeStudio);
  const hasValidMapsUrl =
    (values.useStudioLocation && studioHasDefault) ||
    Boolean(getSafeGoogleMapsUrl(values.googleMapsUrl));

  const sessionDays = Object.entries(values.sessionTimes).filter(
    ([, times]) => Array.isArray(times) && times.length > 0,
  );
  const totalSessions = sessionDays.reduce(
    (sum, [, times]) => sum + times.length,
    0,
  );

  const selectedCategories = normalizeListingCategories(values.categories);
  const customCategories = parseCustomCategories(values.customCategoriesText);
  const allCategoryLabels = [...selectedCategories, ...customCategories];
  const policyMeta =
    CANCELLATION_OPTIONS.find(
      (opt) => opt.value === values.cancellationPolicy,
    ) ?? CANCELLATION_OPTIONS[0];
  const coverPhoto = values.images[0];

  return (
    <section
      ref={sectionRef}
      className="space-y-6"
      aria-label="Policy and Payment"
    >
      <div className="space-y-3">
        <h2 className="gs-title text-[24px] text-foreground">
          Policy &amp; payment
        </h2>

        <form.Field name="cancellationPolicy">
          {(field) => {
            const activePolicyMeta =
              CANCELLATION_OPTIONS.find(
                (opt) => opt.value === field.state.value,
              ) ?? CANCELLATION_OPTIONS[0];
            return (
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
                    const active = field.state.value === opt.value;
                    return (
                      <button
                        key={opt.value}
                        type="button"
                        role="radio"
                        aria-checked={active}
                        onClick={() =>
                          field.setValue(opt.value, { dontValidate: true })
                        }
                        className={`rounded-2xl border px-3 py-2.5 text-center text-[12px] font-bold transition active:scale-95 ${
                          active
                            ? 'border-[var(--ink)] bg-[var(--ink)] text-[var(--ink-foreground)] shadow-xs'
                            : 'border-border bg-card text-foreground hover:border-[var(--ink)]/40'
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
            );
          }}
        </form.Field>
      </div>

      <div className="space-y-3">
        <div className="flex items-baseline justify-between gap-2">
          <h3 className="text-[12px] font-bold uppercase tracking-[0.08em] text-muted-foreground">
            Checkout payment
          </h3>
          {isPaidListing && (
            <span className="text-[11px] font-semibold text-foreground">
              Required to publish
            </span>
          )}
        </div>

        {!isPaidListing ? (
          <div className="flex items-start gap-3 rounded-3xl border border-emerald-200 bg-emerald-50/75 p-4 text-emerald-950">
            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-2xl bg-emerald-100 text-emerald-700">
              <ShieldCheck size={18} aria-hidden="true" />
            </div>
            <div>
              <p className="text-[14px] font-bold">
                Free · auto-confirms without PromptPay
              </p>
              <p className="mt-0.5 text-[12.5px] leading-relaxed text-emerald-900/80">
                Guests confirm their seat right away with no bank transfer or
                PromptPay QR upload required.
              </p>
            </div>
          </div>
        ) : (
          <form.Field name="promptPayQr">
            {(field) => (
              <PromptPayQrUploader
                value={field.state.value}
                onChange={(next) => {
                  field.setValue(next, { dontValidate: true });
                  if (next?.qrImageUrl) clearListingErrors(form, 'promptPayQr');
                }}
                accountNamePlaceholder={studioName}
                idPrefix="workshop-promptpay-qr"
                error={fieldError(field.state.meta.errors)}
                hintText="Shown as a Static PromptPay QR on checkout — guests scan and transfer directly to your account."
              />
            )}
          </form.Field>
        )}
      </div>

      <div
        aria-label="Workshop summary"
        className="space-y-3 rounded-3xl border border-border bg-secondary/35 p-4"
      >
        <div className="flex items-center justify-between gap-2">
          <span className="text-[12px] font-bold uppercase tracking-[0.08em] text-muted-foreground">
            Summary
          </span>
          <span className="text-[13px] font-extrabold text-foreground">
            {isFreeListing ? 'Free (฿0)' : formatPrice(roundedPrice)}
          </span>
        </div>

        <div className="flex items-start gap-3">
          <div className="flex aspect-[4/5] w-16 shrink-0 items-center justify-center overflow-hidden rounded-2xl border border-border bg-card">
            {coverPhoto ? (
              <img
                src={coverPhoto.url}
                alt={coverPhoto.alt}
                className="h-full w-full object-cover"
              />
            ) : (
              <ImageIcon
                size={20}
                className="text-muted-foreground/60"
                aria-hidden="true"
              />
            )}
          </div>

          <div className="min-w-0 flex-1 space-y-1.5">
            <p className="truncate text-[15px] font-bold text-foreground">
              {values.title.trim() || 'Untitled workshop'}
            </p>
            {allCategoryLabels.length > 0 && (
              <p className="truncate text-[12px] font-medium text-muted-foreground">
                {allCategoryLabels.join(' · ')}
              </p>
            )}

            <div className="flex flex-wrap gap-x-3 gap-y-1 pt-0.5 text-[12px] text-muted-foreground">
              <span className="inline-flex items-center gap-1">
                <Clock size={12} aria-hidden="true" />
                {formatDurationHoursLabel(values.durationHours)}
              </span>
              <span className="inline-flex items-center gap-1">
                <Users size={12} aria-hidden="true" />
                Max {values.maxGroupSize}
              </span>
              <span className="inline-flex items-center gap-1">
                <Calendar size={12} aria-hidden="true" />
                {totalSessions === 0
                  ? 'No sessions yet'
                  : `${totalSessions} ${totalSessions === 1 ? 'session' : 'sessions'}`}
              </span>
            </div>

            <div className="flex items-center gap-1 text-[12px] text-muted-foreground">
              <MapPin size={12} className="shrink-0" aria-hidden="true" />
              <span className="truncate">
                {values.useStudioLocation && studioHasDefault
                  ? `At Studio · ${activeStudio?.primary_neighborhood || 'Bangkok'}`
                  : hasValidMapsUrl
                    ? 'Google Maps link added'
                    : 'Location needed to publish'}
              </span>
            </div>
          </div>
        </div>

        <p className="border-t border-border/70 pt-2.5 text-[11.5px] font-medium text-muted-foreground">
          Policy: {policyMeta.label}
        </p>
      </div>
    </section>
  );
}
