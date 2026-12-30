import { Loader2, Share2, Users } from 'lucide-react';
import { Link } from 'react-router-dom';
import { formatClockTime, formatDayMonth } from '../../../shared/utils/format';
import {
  getDraftStepCompletion,
  getUpcomingListingSessions,
  isListingPast,
  type DraftStepCompletion,
  type UpcomingListingSession,
} from '../../utils/hostDashboardMetrics';
import type { Language } from '../../../shared/i18n/language';
import { CategoryIcon } from '../CategoryIcon';
import { HostListingOptionsMenu } from './HostListingOptionsMenu';
import { ShareFallbackLink } from './ShareFallbackLink';
import type { Listing } from '../../../shared/types';
import { useLanguage } from '../../i18n/useLanguage';
import { useHostDashboardTranslation } from '../../i18n/useHostDashboardTranslation';

interface HostListingCardProps {
  listing: Listing;
  draftCompletion?: DraftStepCompletion;
  isBusy: boolean;
  isPublishing?: boolean;
  isDuplicating?: boolean;
  onPublish: (listing: Listing) => void;
  onDuplicate: (listing: Listing) => void;
  onDelete: (listing: Listing) => void;
  // Given only when the Listing's schedule can be shared
  onShare?: (listing: Listing) => void;
  shareFallbackLink?: string | null;
}

const OUTLINE_PILL_CLASS =
  'inline-flex h-[44px] min-w-0 flex-1 items-center justify-center gap-1.5 whitespace-nowrap rounded-[20px] border-[1.5px] border-border bg-card px-4 text-[12px] font-bold uppercase tracking-[0.08em] text-foreground transition hover:bg-secondary active:scale-95 disabled:opacity-50';

const DISABLED_PILL_CLASS =
  'inline-flex h-[44px] min-w-0 flex-1 cursor-not-allowed items-center justify-center gap-1.5 whitespace-nowrap rounded-[20px] border border-border bg-border px-4 text-[12px] font-bold uppercase tracking-[0.08em] text-muted-foreground';

function formatSessionDateTime(
  session: UpcomingListingSession,
  language: Language,
): string {
  const iso = session.dateIso || session.startsAt?.slice(0, 10) || '';
  const dateLabel = iso ? formatDayMonth(iso, language) : '';
  const timeLabel =
    session.startTime || formatClockTime(session.startsAt) || '';
  return [dateLabel, timeLabel].filter(Boolean).join(' ');
}

export function HostListingCard({
  listing,
  draftCompletion,
  isBusy,
  isPublishing = false,
  isDuplicating = false,
  onPublish,
  onDuplicate,
  onDelete,
  onShare,
  shareFallbackLink,
}: HostListingCardProps) {
  const language = useLanguage();
  const { t } = useHostDashboardTranslation();
  const isDraft = listing.status === 'paused';
  const isPast = !isDraft && isListingPast(listing);
  const completion = isDraft
    ? (draftCompletion ?? getDraftStepCompletion(listing))
    : null;
  const upcomingSessions =
    !isDraft && !isPast ? getUpcomingListingSessions(listing) : [];
  const coverUrl = listing.images[0]?.url ?? '';

  return (
    <article className="rounded-3xl border border-border bg-card p-4 shadow-xs">
      <div className="flex items-start gap-3.5">
        <div className="relative h-[78px] w-[78px] shrink-0 overflow-hidden rounded-2xl bg-secondary">
          {coverUrl ? (
            <img
              src={coverUrl}
              alt={listing.title}
              loading="lazy"
              decoding="async"
              width={78}
              height={78}
              className={`h-full w-full object-cover ${
                isDraft ? 'opacity-70 grayscale-[25%]' : ''
              }`}
            />
          ) : (
            <div className="flex h-full w-full items-center justify-center text-muted-foreground">
              <CategoryIcon category={listing.category} size={22} />
            </div>
          )}
        </div>

        <div className="min-w-0 flex-1">
          <div className="flex items-center justify-between gap-2">
            {isDraft ? (
              <span className="inline-flex items-center gap-1 rounded-full bg-secondary px-2.5 py-1 text-[13px] font-semibold leading-4 tracking-[0.1px] text-foreground">
                <span
                  className="h-1.5 w-1.5 rounded-full bg-muted-foreground"
                  aria-hidden="true"
                />
                {t('card.draft')}
              </span>
            ) : (
              <span className="inline-flex items-center gap-1 rounded-full bg-success/10 px-2.5 py-1 text-[13px] font-semibold leading-4 tracking-[0.1px] text-success-foreground">
                <span
                  className="h-1.5 w-1.5 rounded-full bg-success"
                  aria-hidden="true"
                />
                {t('card.published')}
              </span>
            )}

            <div className="flex shrink-0 items-center gap-4">
              {!isDraft && !isPast && onShare && (
                <button
                  type="button"
                  onClick={() => onShare(listing)}
                  aria-label={t('card.shareScheduleNamed', {
                    title: listing.title,
                  })}
                  className="flex h-7 w-7 items-center justify-center rounded-full text-foreground transition hover:bg-secondary active:scale-95"
                >
                  <Share2 size={20} aria-hidden="true" />
                </button>
              )}

              <HostListingOptionsMenu
                listing={listing}
                isDraft={isDraft}
                isPast={isPast}
                isBusy={isBusy}
                isDuplicating={isDuplicating}
                onDuplicate={onDuplicate}
                onDelete={onDelete}
              />
            </div>
          </div>

          <h2 className="gs-title mt-1.5 line-clamp-2 text-[22px] leading-[22.44px] tracking-[-0.22px] text-foreground">
            {listing.title}
          </h2>
        </div>
      </div>

      <div className="pt-3.5">
        <div className="rounded-xl border border-border bg-secondary/75 p-2">
          {isDraft && completion ? (
            <div className="flex items-center justify-between gap-2 text-[12px] leading-[18px]">
              <span className="text-muted-foreground">
                {t('card.stepCompleted', {
                  completed: completion.completedSteps,
                  total: completion.totalSteps,
                })}
              </span>
              <span className="inline-flex shrink-0 items-center gap-1 text-foreground">
                <span
                  className="h-1.5 w-1.5 rounded-full bg-success"
                  aria-hidden="true"
                />
                {completion.isReadyToPublish
                  ? t('card.readyToPublish')
                  : t('card.editToPublish')}
              </span>
            </div>
          ) : isPast ? (
            <p className="text-center text-[12px] leading-[18px] text-muted-foreground">
              {t('card.allSessionsCompleted')}
            </p>
          ) : upcomingSessions.length === 0 ? (
            <p className="text-center text-[12px] leading-[18px] text-muted-foreground">
              {t('card.noSessionsScheduled')}
            </p>
          ) : (
            <div className="flex flex-col items-center gap-1">
              {upcomingSessions.map((session) => (
                <Link
                  key={session.id || session.startsAt}
                  to={`/host/${listing.slug}/guests`}
                  className="flex h-5 w-full items-center justify-between gap-2 rounded-md text-[12px] leading-[18px] transition hover:opacity-80"
                >
                  <span className="truncate text-muted-foreground">
                    {formatSessionDateTime(session, language)}
                  </span>
                  <span className="inline-flex shrink-0 items-center gap-1 font-bold tracking-[0.88px] text-foreground">
                    <Users
                      size={16}
                      className="text-muted-foreground"
                      aria-hidden="true"
                    />
                    <span>
                      {session.bookedSeats}/{session.capacity}
                    </span>
                  </span>
                </Link>
              ))}
              <Link
                to={`/host/${listing.slug}/guests`}
                className="inline-flex items-center justify-center text-[12px] font-bold uppercase tracking-[0.08em] text-success-foreground transition hover:opacity-80"
              >
                {t('card.viewAll')}
              </Link>
            </div>
          )}
        </div>
      </div>

      <div className="flex items-center gap-2 pt-3.5">
        {isDraft && completion ? (
          <>
            <Link
              to={`/host/${listing.slug}/edit`}
              className={OUTLINE_PILL_CLASS}
            >
              {t('card.edit')}
            </Link>
            <button
              type="button"
              disabled={isBusy || !completion.isReadyToPublish}
              onClick={() => onPublish(listing)}
              aria-label={t('card.publishNamed', { title: listing.title })}
              className={
                completion.isReadyToPublish
                  ? OUTLINE_PILL_CLASS
                  : DISABLED_PILL_CLASS
              }
            >
              {isPublishing && (
                <Loader2
                  size={13}
                  className="animate-spin"
                  aria-hidden="true"
                />
              )}
              <span>{t('card.publish')}</span>
            </button>
          </>
        ) : isPast ? (
          <>
            <button
              type="button"
              disabled={isBusy}
              onClick={() => onDuplicate(listing)}
              aria-label={t('card.duplicateNamed', { title: listing.title })}
              className={OUTLINE_PILL_CLASS}
            >
              {isDuplicating && (
                <Loader2
                  size={13}
                  className="animate-spin"
                  aria-hidden="true"
                />
              )}
              <span>
                {isDuplicating ? t('card.duplicating') : t('card.duplicate')}
              </span>
            </button>
            <button
              type="button"
              onClick={() => {
                // Flow wired in a follow-up
              }}
              className={OUTLINE_PILL_CLASS}
            >
              {t('card.viewPayment')}
            </button>
          </>
        ) : (
          <>
            <Link
              to={`/host/${listing.slug}/edit`}
              className={OUTLINE_PILL_CLASS}
            >
              {t('card.edit')}
            </Link>
            <button
              type="button"
              onClick={() => {
                // Flow wired in a follow-up
              }}
              className={OUTLINE_PILL_CLASS}
            >
              {t('card.viewPayment')}
            </button>
          </>
        )}
      </div>

      {shareFallbackLink && <ShareFallbackLink url={shareFallbackLink} />}
    </article>
  );
}
