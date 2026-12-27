import { useLanguage } from '../../i18n/useLanguage';
import {
  Baby,
  Clock,
  ExternalLink,
  Gift,
  MapPin,
  Sparkles,
  Star,
  Tag,
  Users,
} from 'lucide-react';
import {
  formatDuration,
  formatListingPriceLabel,
  formatYouthNoteText,
  formatPrice,
  getListingPriceSubtext,
} from '../../../shared/utils/format';
import { isSkillLevel } from '../../utils/skillLevel';
import { hasUpcomingDates } from '../../utils/bookingSessionSelection';
import { getSafeGoogleMapsUrl } from '../../utils/studioProfile';
import type { Listing } from '../../../shared/types';
import { useListingTranslation } from '../../i18n/useListingTranslation';
import { useListingDefaults } from '../../i18n/useListingDefaults';
import { useNeighborhoodLabel } from '../../i18n/useLabels';

interface ListingSummaryProps {
  listing: Listing;
  displayedRating: number;
  displayedReviewCount: number;
}

function isDerivedTagline(tagline: string, intro: string): boolean {
  const cleanTagline = tagline.trim();
  const cleanIntro = intro.trim();
  if (!cleanTagline || !cleanIntro) return false;
  if (cleanIntro === cleanTagline) return true;
  const collapsed = cleanIntro.replace(/\s+/g, ' ');
  const prefix = cleanTagline.replace(/…$/, '');
  return collapsed.startsWith(prefix);
}

export function ListingSummary({
  listing,
  displayedRating,
  displayedReviewCount,
}: ListingSummaryProps) {
  const { t } = useListingTranslation();
  const neighborhoodName = useNeighborhoodLabel();
  const { intro } = useListingDefaults(listing);
  const language = useLanguage();
  const trimmedTagline = listing.tagline.trim();
  const trimmedIntro = intro.trim();
  const showTaglineAndIntro =
    Boolean(trimmedTagline) &&
    Boolean(trimmedIntro) &&
    !isDerivedTagline(trimmedTagline, trimmedIntro);
  const primaryDescription = trimmedIntro || trimmedTagline;

  const highlights = (listing.highlights ?? [])
    .map((h) => h.trim())
    .filter(Boolean);
  const takeHome = listing.about.takeHome?.trim();
  const youthNote = listing.youthNote?.trim();
  const pricingOptions = listing.pricingOptions ?? [];
  const safeMapsUrl = getSafeGoogleMapsUrl(listing.googleMapsUrl);
  const meetingNote = listing.meetingNote?.trim();

  const level = listing.level ?? 'All levels';
  return (
    <>
      <div className="flex items-start justify-between gap-4">
        <div className="min-w-0 flex-1">
          <h1 className="gs-title text-[30px] leading-[1.06] text-foreground">
            {listing.title}
          </h1>
          <div className="mt-2 flex flex-wrap items-center gap-x-2 gap-y-1 text-[13px] font-medium text-muted-foreground">
            <span className="inline-flex items-center gap-1 font-bold text-foreground">
              <Star
                size={14}
                className="fill-star text-star"
                aria-hidden="true"
              />
              {displayedRating > 0 && displayedReviewCount > 0
                ? displayedRating.toFixed(1)
                : t('newRating')}
            </span>
            <span aria-hidden="true">·</span>
            <span>{neighborhoodName(listing.neighborhood)}</span>
            <span aria-hidden="true">·</span>
            <span>{formatDuration(listing.durationHours, language)}</span>
            <span aria-hidden="true">·</span>
            <span>
              {isSkillLevel(level) ? t(`common:skillLevel.${level}`) : level}
            </span>
          </div>
        </div>

        <div className="shrink-0 text-right">
          <p className="text-[22px] font-bold leading-tight text-foreground">
            {formatListingPriceLabel(listing, language)}
          </p>
          <p className="text-xs font-medium text-muted-foreground">
            {getListingPriceSubtext(listing, language)}
          </p>
        </div>
      </div>

      {showTaglineAndIntro ? (
        <div className="space-y-2.5">
          <p className="text-[15px] font-medium leading-relaxed text-foreground">
            {trimmedTagline}
          </p>
          <p className="whitespace-pre-line text-[14.5px] leading-relaxed text-foreground/85">
            {trimmedIntro}
          </p>
        </div>
      ) : (
        primaryDescription && (
          <p className="whitespace-pre-line text-[15px] leading-relaxed text-foreground/85">
            {primaryDescription}
          </p>
        )
      )}

      {highlights.length > 0 && (
        <div className="flex flex-wrap gap-2" aria-label={t('highlights')}>
          {highlights.map((chip) => (
            <span
              key={chip}
              className="inline-flex items-center gap-1.5 rounded-full bg-secondary px-3 py-1.5 text-[12px] font-semibold text-foreground"
            >
              <Sparkles
                size={12}
                className="shrink-0 text-brand-foreground"
                aria-hidden="true"
              />
              <span>{chip}</span>
            </span>
          ))}
        </div>
      )}

      {(takeHome || youthNote) && (
        <div className="space-y-2 rounded-2xl border border-border bg-card px-4 py-3">
          {takeHome && (
            <div className="flex items-start gap-2.5 text-[13px]">
              <Gift
                size={15}
                className="mt-0.5 shrink-0 text-foreground"
                aria-hidden="true"
              />
              <div className="min-w-0">
                <span className="font-bold text-foreground">
                  {t('takeHomeLabel')}{' '}
                </span>
                <span className="text-foreground/85">{takeHome}</span>
              </div>
            </div>
          )}
          {youthNote && (
            <div className="flex items-start gap-2.5 text-[13px]">
              <Baby
                size={15}
                className="mt-0.5 shrink-0 text-foreground"
                aria-hidden="true"
              />
              <div className="min-w-0">
                <span className="font-bold text-foreground">
                  {t('ageRange')}{' '}
                </span>
                <span className="text-foreground/85">
                  {formatYouthNoteText(youthNote, language)}
                </span>
              </div>
            </div>
          )}
        </div>
      )}

      {pricingOptions.length > 0 && (
        <section
          aria-label={t('packageOptions')}
          className="rounded-2xl border border-border bg-card p-4"
        >
          <div className="flex items-center gap-1.5">
            <Tag size={14} className="text-foreground" aria-hidden="true" />
            <h2 className="text-[14px] font-bold text-foreground">
              {t('packageOptions')}
            </h2>
          </div>
          <ul className="mt-3 divide-y divide-border/70">
            {pricingOptions.map((option) => (
              <li
                key={option.id}
                className="flex items-start justify-between gap-3 py-2.5 first:pt-0 last:pb-0"
              >
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className="text-[14px] font-bold text-foreground">
                      {option.name}
                    </span>
                    <span className="rounded-full bg-secondary px-2 py-0.5 text-[11px] font-semibold text-muted-foreground">
                      {t('seatCount', { count: option.seatsPerUnit })}
                    </span>
                  </div>
                  {option.description?.trim() && (
                    <p className="mt-0.5 text-[12.5px] leading-snug text-muted-foreground">
                      {option.description.trim()}
                    </p>
                  )}
                </div>
                <span className="shrink-0 text-[14px] font-bold tabular-nums text-foreground">
                  {formatPrice(option.price, language)}
                </span>
              </li>
            ))}
          </ul>
        </section>
      )}

      <div className="grid grid-cols-3 gap-2.5">
        <div className="rounded-2xl bg-secondary px-3 py-3">
          <div className="flex items-center gap-1 text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">
            <MapPin size={12} aria-hidden="true" />
            <span>{t('meetAt')}</span>
          </div>
          <p className="mt-1.5 line-clamp-2 text-[13px] font-semibold leading-snug text-foreground">
            {listing.meetingPoint}
          </p>
        </div>

        <div className="rounded-2xl bg-secondary px-3 py-3">
          <div className="flex items-center gap-1 text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">
            <Clock size={12} aria-hidden="true" />
            <span>{t('duration')}</span>
          </div>
          <p className="mt-1.5 text-[13px] font-semibold leading-snug text-foreground">
            {formatDuration(listing.durationHours, language)}
          </p>
          {hasUpcomingDates(listing) && (
            <p className="mt-0.5 text-[11px] text-muted-foreground">
              {t(`common:timeOfDay.${listing.timeOfDay}`)}
            </p>
          )}
        </div>

        <div className="rounded-2xl bg-secondary px-3 py-3">
          <div className="flex items-center gap-1 text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">
            <Users size={12} aria-hidden="true" />
            <span>{t('group')}</span>
          </div>
          <p className="mt-1.5 text-[13px] font-semibold leading-snug text-foreground">
            {t('maxGroup', { count: listing.maxGroupSize })}
          </p>
          <p className="mt-0.5 text-[11px] text-muted-foreground">
            {t('smallGroup')}
          </p>
        </div>
      </div>

      {(safeMapsUrl || meetingNote) && (
        <div className="flex flex-wrap items-center justify-between gap-2.5 rounded-2xl border border-border bg-card px-4 py-3">
          <div className="min-w-0 flex-1">
            <p className="text-[13px] font-bold text-foreground">
              {listing.meetingPoint} · {neighborhoodName(listing.neighborhood)}
            </p>
            {meetingNote && (
              <p className="mt-0.5 text-[12.5px] leading-snug text-muted-foreground">
                {meetingNote}
              </p>
            )}
          </div>
          {safeMapsUrl && (
            <a
              href={safeMapsUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex shrink-0 items-center gap-1.5 rounded-full border border-border bg-secondary px-3.5 py-2 text-[12px] font-bold text-foreground transition hover:bg-border/60 active:scale-95"
            >
              <MapPin size={13} aria-hidden="true" />
              <span>{t('openMaps')}</span>
              <ExternalLink size={12} aria-hidden="true" />
            </a>
          )}
        </div>
      )}
    </>
  );
}
