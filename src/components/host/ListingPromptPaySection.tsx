import { useLanguage } from '../../i18n/useLanguage';
import { useEffect, useState, type RefObject } from 'react';
import { useSelector } from '@tanstack/react-form';
import {
  Calendar,
  Clock,
  Image as ImageIcon,
  MapPin,
  MessageCircle,
  ShieldCheck,
  Tag,
  Users,
} from 'lucide-react';
import type { StudioRow } from '../../lib/supabase';
import {
  formatFreeWithZero,
  formatFromFree,
  formatFromPrice,
  formatPrice,
} from '../../../shared/utils/format';
import {
  countSessionKeys,
  deriveWizardPricingSummary,
  getCancellationPolicyMeta,
  hasStudioDefaultLocation,
  normalizeListingCategories,
} from '../../utils/listingForm';
import { parseCustomCategories } from '../../utils/personalization';
import { getSafeGoogleMapsUrl } from '../../utils/studioProfile';
import { PromptPayQrUploader } from './PromptPayQrUploader';
import {
  clearListingErrors,
  fieldError,
  type ListingFormApi,
} from './useListingForm';
import type { StartUpload } from './useUploadTracker';
import { useHostListingTranslation } from '../../i18n/useHostListingTranslation';
import {
  hostDurationLabel,
  hostPolicyHelper,
  hostPolicyLabel,
} from '../../i18n/hostText';
import { useCategoryLabel, useNeighborhoodLabel } from '../../i18n/useLabels';

interface ListingPromptPaySectionProps {
  sectionRef: RefObject<HTMLElement | null>;
  form: ListingFormApi;
  activeStudio: StudioRow | null | undefined;
  onUploadStart: StartUpload;
  isSaving: boolean;
  lockedSessionKeys: ReadonlySet<string>;
}

export function ListingPromptPaySection({
  sectionRef,
  form,
  activeStudio,
  onUploadStart,
  isSaving,
  lockedSessionKeys,
}: ListingPromptPaySectionProps) {
  const language = useLanguage();
  const { t } = useHostListingTranslation();
  const categoryName = useCategoryLabel();
  const neighborhoodName = useNeighborhoodLabel();
  const [hasQrUpload, setHasQrUpload] = useState(false);
  const startQrUpload: StartUpload = () => {
    const finishUpload = onUploadStart();
    if (finishUpload) setHasQrUpload(true);
    return finishUpload;
  };
  const values = useSelector(form.store, (state) => state.values);
  const pricingSummary = deriveWizardPricingSummary(values);
  const { isPaidListing, basePrice, minPrice, maxPrice, optionCount } =
    pricingSummary;
  // The hidden uploader keeps its field mounted, so the field's error does not drop by itself
  useEffect(() => {
    if (!isPaidListing) clearListingErrors(form, 'promptPayQr');
  }, [form, isPaidListing]);

  const studioName = activeStudio?.name?.trim() || t('location.yourStudio');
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

  const pastSessions = countSessionKeys(values.sessionTimes, lockedSessionKeys);

  const selectedCategories = normalizeListingCategories(values.categories);
  const customCategories = parseCustomCategories(values.customCategoriesText);
  const allCategoryLabels = [
    ...selectedCategories.map(categoryName),
    ...customCategories,
  ];
  const policyMeta = getCancellationPolicyMeta(values.cancellationPolicy);
  const coverPhoto = values.images[0];

  const summaryPriceLabel = !isPaidListing
    ? formatFreeWithZero(language)
    : values.pricingMode === 'packages' && minPrice !== maxPrice
      ? minPrice === 0
        ? formatFromFree(language)
        : formatFromPrice(minPrice, language)
      : formatPrice(basePrice, language);

  return (
    <section
      ref={sectionRef}
      className="space-y-6"
      aria-label={t('payment.section')}
    >
      <div className="space-y-3">
        <h2 className="gs-title text-[24px] text-foreground">
          {t('payment.heading')}
        </h2>

        <form.Field name="cancellationPolicy">
          {(field) => {
            const activePolicy = field.state.value;
            const activePolicyMeta = getCancellationPolicyMeta(activePolicy);
            const isLegacyPolicy = activePolicy !== 'non_refundable';

            return (
              <div>
                <span className="block text-[12px] font-bold uppercase tracking-[0.08em] text-muted-foreground">
                  {t('payment.policy')}
                </span>

                {isLegacyPolicy ? (
                  <div className="mt-2 space-y-2.5 rounded-3xl border border-border bg-card p-4">
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <p className="text-[14px] font-bold text-foreground">
                          {hostPolicyLabel(activePolicyMeta.value)}
                        </p>
                        <p className="mt-0.5 text-[12.5px] leading-relaxed text-muted-foreground">
                          {hostPolicyHelper(activePolicyMeta.value)}
                        </p>
                      </div>
                      <span className="shrink-0 rounded-full bg-secondary px-2.5 py-0.5 text-[10.5px] font-bold text-muted-foreground">
                        {t('payment.legacy')}
                      </span>
                    </div>
                    <button
                      type="button"
                      onClick={() =>
                        field.setValue('non_refundable', { dontValidate: true })
                      }
                      className="rounded-full border border-border bg-secondary px-3 py-1.5 text-[11.5px] font-bold text-foreground transition hover:bg-border/70 active:scale-95"
                    >
                      {t('payment.switchNonRefundable')}
                    </button>
                  </div>
                ) : (
                  <div className="mt-2 flex items-start gap-3 rounded-3xl border border-border bg-card p-4">
                    <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-2xl bg-secondary text-foreground">
                      <MessageCircle size={18} aria-hidden="true" />
                    </div>
                    <div>
                      <p className="text-[14px] font-bold text-foreground">
                        {t('payment.nonRefundable')}
                      </p>
                      <p className="mt-0.5 text-[12.5px] leading-relaxed text-muted-foreground">
                        {t('payment.nonRefundableBody')}
                      </p>
                    </div>
                  </div>
                )}
              </div>
            );
          }}
        </form.Field>
      </div>

      <div className="space-y-3">
        <div className="flex items-baseline justify-between gap-2">
          <h3 className="text-[12px] font-bold uppercase tracking-[0.08em] text-muted-foreground">
            {t('payment.checkout')}
          </h3>
          {isPaidListing && (
            <span className="text-[11px] font-semibold text-foreground">
              {t('requiredToPublish')}
            </span>
          )}
        </div>

        {/* Stays mounted after an upload starts: a price retyped later must show its QR or its error */}
        {(isPaidListing || hasQrUpload) && (
          <div hidden={!isPaidListing}>
            <form.Field name="promptPayQr">
              {(field) => (
                <PromptPayQrUploader
                  value={field.state.value}
                  onChange={(next) => {
                    field.setValue(next, { dontValidate: true });
                    if (next?.qrImageUrl)
                      clearListingErrors(form, 'promptPayQr');
                  }}
                  onUploadStart={startQrUpload}
                  isSaving={isSaving}
                  accountNamePlaceholder={studioName}
                  idPrefix="workshop-promptpay-qr"
                  error={fieldError(field.state.meta.errors)}
                  hintText={t('payment.qrHint')}
                />
              )}
            </form.Field>
          </div>
        )}
        {!isPaidListing && (
          <div className="flex items-start gap-3 rounded-3xl border border-emerald-200 bg-emerald-50/75 p-4 text-emerald-950">
            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-2xl bg-emerald-100 text-emerald-700">
              <ShieldCheck size={18} aria-hidden="true" />
            </div>
            <div>
              <p className="text-[14px] font-bold">{t('price.freeAuto')}</p>
              <p className="mt-0.5 text-[12.5px] leading-relaxed text-emerald-900/80">
                {t('payment.freeBody')}
              </p>
            </div>
          </div>
        )}
      </div>

      <div
        aria-label={t('summary.section')}
        className="space-y-3 rounded-3xl border border-border bg-secondary/35 p-4"
      >
        <div className="flex items-center justify-between gap-2">
          <span className="text-[12px] font-bold uppercase tracking-[0.08em] text-muted-foreground">
            {t('summary.title')}
          </span>
          <span className="text-[13px] font-extrabold text-foreground">
            {summaryPriceLabel}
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
              {values.title.trim() || t('summary.untitled')}
            </p>
            {allCategoryLabels.length > 0 && (
              <p className="truncate text-[12px] font-medium text-muted-foreground">
                {allCategoryLabels.join(' · ')}
              </p>
            )}

            <div className="flex flex-wrap gap-x-3 gap-y-1 pt-0.5 text-[12px] text-muted-foreground">
              <span className="inline-flex items-center gap-1">
                <Clock size={12} aria-hidden="true" />
                {hostDurationLabel(values.durationHours)}
              </span>
              <span className="inline-flex items-center gap-1">
                <Users size={12} aria-hidden="true" />
                {t('summary.max', { count: values.maxGroupSize })}
              </span>
              <span className="inline-flex items-center gap-1">
                <Calendar size={12} aria-hidden="true" />
                {totalSessions === 0
                  ? t('summary.noSessions')
                  : t('summary.sessions', { count: totalSessions })}
                {pastSessions > 0 &&
                  ` ${t('summary.past', { count: pastSessions })}`}
              </span>
              {values.pricingMode === 'packages' && optionCount > 0 && (
                <span className="inline-flex items-center gap-1">
                  <Tag size={12} aria-hidden="true" />
                  {t('summary.packages', { count: optionCount })}
                </span>
              )}
            </div>

            <div className="flex items-center gap-1 text-[12px] text-muted-foreground">
              <MapPin size={12} className="shrink-0" aria-hidden="true" />
              <span className="truncate">
                {values.useStudioLocation && studioHasDefault
                  ? t('summary.atStudio', {
                      neighborhood: activeStudio?.primary_neighborhood
                        ? neighborhoodName(activeStudio.primary_neighborhood)
                        : t('summary.bangkok'),
                    })
                  : hasValidMapsUrl
                    ? t('summary.mapsAdded')
                    : t('summary.locationNeeded')}
              </span>
            </div>
          </div>
        </div>

        <p className="border-t border-border/70 pt-2.5 text-[11.5px] font-medium text-muted-foreground">
          {t('summary.policy', {
            policy: hostPolicyLabel(policyMeta.value),
          })}
        </p>
      </div>
    </section>
  );
}
