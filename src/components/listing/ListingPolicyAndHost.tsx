import { BadgeCheck, ChevronRight, ShieldCheck } from 'lucide-react';
import { Link } from 'react-router-dom';
import type { Listing } from '../../../shared/types';
import {
  getListingScheduleLink,
  type ListingOrigin,
} from '../../../shared/utils/navigation';
import { useListingTranslation } from '../../i18n/useListingTranslation';
import { useListingDefaults } from '../../i18n/useListingDefaults';

export function ListingPolicyAndHost({
  listing,
  origin,
}: {
  listing: Listing;
  origin: ListingOrigin;
}) {
  const { t } = useListingTranslation();
  const { hostName, hostBio } = useListingDefaults(listing);
  const schedule = listing.studioSlug
    ? getListingScheduleLink(listing.studioSlug, listing.slug, origin)
    : null;
  return (
    <>
      <div className="flex items-start gap-3 rounded-2xl border border-border bg-card px-4 py-3.5">
        <span className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-secondary text-foreground">
          <ShieldCheck size={16} aria-hidden="true" />
        </span>
        <div>
          <p className="text-[13px] font-bold text-foreground">{t('policy')}</p>
          <p className="mt-0.5 text-[13px] leading-relaxed text-muted-foreground">
            {listing.cancellationPolicyCode
              ? t(`common:cancellationPolicy.${listing.cancellationPolicyCode}`)
              : listing.cancellationPolicy}
          </p>
        </div>
      </div>

      <div className="rounded-2xl bg-secondary/70 p-4">
        <div className="flex items-center justify-between gap-2">
          <p className="text-[11px] font-semibold uppercase tracking-[0.1em] text-muted-foreground">
            {t('hostedBy')}
          </p>
          {listing.studioVerificationStatus === 'approved' && (
            <span className="inline-flex items-center gap-1 rounded-full bg-white px-2.5 py-0.5 text-[11px] font-bold text-foreground shadow-2xs">
              <BadgeCheck
                size={13}
                className="text-success"
                aria-hidden="true"
              />
              {t('verifiedStudio')}
            </span>
          )}
        </div>
        <p className="mt-1 text-[15px] font-bold text-foreground">{hostName}</p>
        <p className="mt-1 text-[13px] leading-relaxed text-muted-foreground">
          {hostBio}
        </p>
        {schedule && (
          <Link
            to={schedule.to}
            state={schedule.state}
            className="-mb-2 mt-1 inline-flex min-h-10 items-center gap-1 text-[13px] font-bold text-foreground underline"
          >
            {t('seeAllSessions')}
            <ChevronRight size={14} aria-hidden="true" />
          </Link>
        )}
      </div>
    </>
  );
}
