import type { RefObject } from 'react';
import { useSelector } from '@tanstack/react-form';
import { Image as ImageIcon } from 'lucide-react';
import type { StudioRow } from '../../../lib/supabase';
import {
  formatDateShort,
  formatFreeWithZero,
  formatPrice,
} from '../../../../shared/utils/format';
import {
  VENUE_TBD_LABEL,
  derivePriceInfo,
  deriveWizardPricingSummary,
  formatIncludedItem,
  hasStudioDefaultLocation,
  normalizeListingCategories,
} from '../../../utils/listingForm';
import { parseCustomCategories } from '../../../utils/personalization';
import { useHostListingTranslation } from '../../../i18n/useHostListingTranslation';
import { useLanguage } from '../../../i18n/useLanguage';
import {
  useCategoryLabel,
  useNeighborhoodLabel,
} from '../../../i18n/useLabels';
import type { ListingFormApi } from '../useListingForm';
import type { WizardStepId } from './wizardSteps';

export interface StepPreviewProps {
  form: ListingFormApi;
  studio?: StudioRow | null;
  onJumpToStep: (stepId: WizardStepId) => void;
  sectionRef?: RefObject<HTMLElement | null>;
}

function getFirstSessionSummary(
  sessionTimes: Record<string, string[]>,
  language: ReturnType<typeof useLanguage>,
): { firstLabel: string | null; totalCount: number } {
  const entries = Object.entries(sessionTimes)
    .filter(([, times]) => Array.isArray(times) && times.length > 0)
    .sort(([a], [b]) => a.localeCompare(b));
  const totalCount = entries.reduce((sum, [, times]) => sum + times.length, 0);
  if (entries.length === 0) return { firstLabel: null, totalCount: 0 };
  const [firstDate, firstTimes] = entries[0];
  const sortedTimes = [...firstTimes].sort();
  return {
    firstLabel: `${formatDateShort(firstDate, language)} · ${sortedTimes[0]}`,
    totalCount,
  };
}

export function StepPreview({
  form,
  studio,
  onJumpToStep,
  sectionRef,
}: StepPreviewProps) {
  const { t } = useHostListingTranslation();
  const language = useLanguage();
  const categoryName = useCategoryLabel();
  const neighborhoodName = useNeighborhoodLabel();

  const values = useSelector(form.store, (state) => state.values);
  const pricingSummary = deriveWizardPricingSummary(values);
  const { isPaidListing, basePrice } = pricingSummary;

  const coverPhoto = values.images[0];
  const selectedCategories = normalizeListingCategories(values.categories);
  const customCategories = parseCustomCategories(values.customCategoriesText);
  const primaryCategoryLabel =
    selectedCategories.length > 0
      ? categoryName(selectedCategories[0])
      : customCategories[0] || '';
  const durationMinutes = Math.round(values.durationHours * 60);
  const hostName =
    values.hostName?.trim() || studio?.name?.trim() || t('location.yourStudio');
  const neighborhood = studio?.primary_neighborhood
    ? neighborhoodName(studio.primary_neighborhood)
    : t('summary.bangkok');

  const pricingStyle = values.pricingStyle ?? 'per_guest';
  const priceLabel = isPaidListing
    ? formatPrice(basePrice, language)
    : formatFreeWithZero(language);
  const priceSuffix =
    pricingStyle === 'private_group'
      ? t('wizard.preview.privateGroupSuffix')
      : t('wizard.preview.perGuestSuffix');

  const duoRaw = values.duoPriceStr?.trim() ?? '';
  const duoInfo = derivePriceInfo(duoRaw);
  const duoBadgeLabel =
    duoRaw && duoInfo.isPriceValid && Math.round(duoInfo.parsedPrice) > 0
      ? t('wizard.preview.duoBadge', {
          price: formatPrice(Math.round(duoInfo.parsedPrice), language),
        })
      : null;

  const ebRaw = values.earlyBirdPercentStr?.trim() ?? '';
  const ebPct = Number(ebRaw);
  const earlyBirdBadgeLabel =
    ebRaw && Number.isInteger(ebPct) && ebPct >= 1 && ebPct <= 99
      ? t('wizard.preview.earlyBirdBadge', { percent: ebPct })
      : null;

  const { firstLabel, totalCount } = getFirstSessionSummary(
    values.sessionTimes,
    language,
  );
  const scheduleSummary = values.datesFlexible
    ? t('wizard.preview.scheduleTbd')
    : firstLabel
      ? totalCount > 1
        ? `${firstLabel} (+${totalCount - 1})`
        : firstLabel
      : t('summary.noSessions');

  const validSteps = values.steps.filter(
    (s) => s.title.trim().length > 0 || s.description.trim().length > 0,
  );
  const itinerarySummary =
    validSteps.length > 0
      ? t('wizard.preview.itinerarySummary', {
          count: validSteps.length,
          minutes: durationMinutes,
        })
      : t('wizard.preview.itineraryEmpty');

  const includedLabels =
    (values.includedItems ?? []).length > 0
      ? (values.includedItems ?? []).map(formatIncludedItem).filter(Boolean)
      : values.included.map((i) => i.trim()).filter(Boolean);
  const includedSummary =
    includedLabels.length > 0
      ? includedLabels.join(', ')
      : t('wizard.preview.includedEmpty');

  const locationSummary = values.venueFlexible
    ? VENUE_TBD_LABEL
    : values.useStudioLocation && hasStudioDefaultLocation(studio)
      ? t('summary.atStudio', { neighborhood })
      : values.meetingPoint.trim() ||
        values.meetingNote.trim() ||
        (values.googleMapsUrl.trim()
          ? t('summary.mapsAdded')
          : t('summary.locationNeeded'));

  const paymentSummary = !isPaidListing
    ? t('wizard.payment.summaryFree')
    : values.promptPayQr?.qrImageUrl?.trim()
      ? t('wizard.payment.summaryReady')
      : t('wizard.payment.summaryMissing');

  return (
    <section
      ref={sectionRef}
      aria-label={t('wizard.preview.title')}
      className="flex flex-col gap-4"
    >
      <div className="rounded-xl bg-secondary px-3.5 py-3">
        <h2 className="gs-title text-[24px] text-foreground">
          {t('wizard.preview.title')}
        </h2>
        <p className="mt-1 text-[12px] leading-relaxed text-muted-foreground">
          {t('wizard.preview.subtitle')}
        </p>
      </div>

      <div className="overflow-hidden rounded-2xl border border-border bg-card">
        <div className="relative h-[140px] w-full bg-secondary">
          {coverPhoto ? (
            <img
              src={coverPhoto.url}
              alt={coverPhoto.alt}
              className="h-full w-full object-cover"
            />
          ) : (
            <div className="flex h-full w-full items-center justify-center text-muted-foreground/60">
              <ImageIcon size={28} aria-hidden="true" />
            </div>
          )}

          <div className="absolute top-3 left-3 flex flex-wrap items-center gap-1.5">
            {primaryCategoryLabel && (
              <span className="rounded-full bg-background/95 px-2.5 py-1 text-[11px] font-semibold text-foreground shadow-xs">
                {primaryCategoryLabel}
              </span>
            )}
            <span className="rounded-full bg-ink/85 px-2.5 py-1 text-[11px] font-semibold text-ink-foreground">
              {durationMinutes} {t('wizard.duration.minutesUnit')}
            </span>
          </div>

          <button
            type="button"
            onClick={() => onJumpToStep('photos')}
            aria-label={`${t('wizard.preview.edit')} ${t('photos.title')}`}
            className="absolute top-3 right-3 cursor-pointer rounded-full bg-background/95 px-2.5 py-1 text-[11px] font-semibold text-success-foreground shadow-xs transition hover:bg-background"
          >
            {t('wizard.preview.edit')}
          </button>
        </div>

        <div className="space-y-1.5 p-3.5">
          <div className="flex items-start justify-between gap-2">
            <h3 className="text-[16px] font-bold leading-snug text-foreground">
              {values.title.trim() || t('summary.untitled')}
            </h3>
            <button
              type="button"
              onClick={() => onJumpToStep('about')}
              aria-label={`${t('wizard.preview.edit')} ${t('basics.title')}`}
              className="shrink-0 cursor-pointer px-1 text-[13px] font-semibold text-success-foreground transition hover:opacity-80"
            >
              {t('wizard.preview.edit')}
            </button>
          </div>

          <p className="text-[13px] text-muted-foreground">
            {t('wizard.preview.hostedBy', {
              host: hostName,
              neighborhood,
            })}
          </p>

          <div className="flex flex-wrap items-center gap-2 pt-0.5">
            <span className="text-[16px] font-bold text-foreground">
              {priceLabel}
            </span>
            <span className="text-[12px] text-muted-foreground">
              {priceSuffix}
            </span>
            {duoBadgeLabel && (
              <span className="rounded-full bg-success/15 px-2 py-0.5 text-[11px] font-semibold text-success-foreground">
                {duoBadgeLabel}
              </span>
            )}
            {earlyBirdBadgeLabel && (
              <span className="rounded-full bg-success/15 px-2 py-0.5 text-[11px] font-semibold text-success-foreground">
                {earlyBirdBadgeLabel}
              </span>
            )}
          </div>
        </div>
      </div>

      <div className="divide-y divide-border rounded-xl border border-border bg-card px-3.5">
        <PreviewRow
          label={t('location.title')}
          value={locationSummary}
          editLabel={t('wizard.preview.edit')}
          onEdit={() => onJumpToStep('meeting_point')}
        />
        <PreviewRow
          label={t('wizard.preview.schedule')}
          value={scheduleSummary}
          editLabel={t('wizard.preview.edit')}
          onEdit={() => onJumpToStep('dates')}
        />
        <PreviewRow
          label={t('wizard.preview.itinerary')}
          value={itinerarySummary}
          editLabel={t('wizard.preview.edit')}
          onEdit={() => onJumpToStep('itinerary')}
        />
        <PreviewRow
          label={t('wizard.preview.included')}
          value={includedSummary}
          editLabel={t('wizard.preview.edit')}
          onEdit={() => onJumpToStep('included')}
        />
        <PreviewRow
          label={t('wizard.preview.pricing')}
          value={t('wizard.preview.pricingSummary', {
            price: priceLabel,
            max: values.maxGroupSize,
          })}
          editLabel={t('wizard.preview.edit')}
          onEdit={() => onJumpToStep('pricing')}
        />
        <PreviewRow
          label={t('wizard.preview.paymentSectionTitle')}
          value={paymentSummary}
          editLabel={t('wizard.preview.edit')}
          onEdit={() => onJumpToStep('payment')}
        />
      </div>
    </section>
  );
}

interface PreviewRowProps {
  label: string;
  value: string;
  editLabel: string;
  onEdit: () => void;
}

function PreviewRow({ label, value, editLabel, onEdit }: PreviewRowProps) {
  return (
    <div className="flex items-center gap-2 py-2.5">
      <div className="min-w-0 flex-1 space-y-0.5">
        <p className="text-[12px] font-semibold text-foreground">{label}</p>
        <p className="truncate text-[12px] text-muted-foreground">{value}</p>
      </div>
      <button
        type="button"
        onClick={onEdit}
        aria-label={`${editLabel} ${label}`}
        className="flex h-10 shrink-0 cursor-pointer items-center justify-center px-2 text-[13px] font-semibold text-success-foreground transition hover:opacity-80"
      >
        {editLabel}
      </button>
    </div>
  );
}
