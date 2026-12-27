import { ChevronRight } from 'lucide-react';
import { Link } from 'react-router-dom';
import { useLanguage } from '../../i18n/useLanguage';
import type { Listing, Session } from '../../../shared/types';
import { isSessionOpen } from '../../utils/bookingSessionSelection';
import {
  formatDuration,
  formatListingPriceLabel,
  formatSeatsLeft,
} from '../../../shared/utils/format';
import {
  createListingNavState,
  getListingPath,
  type StudioScheduleOrigin,
} from '../../../shared/utils/navigation';

const HOUR_MS = 60 * 60 * 1000;

interface ScheduleSessionRowProps {
  listing: Listing;
  session: Session;
  origin: StudioScheduleOrigin;
}

export function ScheduleSessionRow({
  listing,
  session,
  origin,
}: ScheduleSessionRowProps) {
  const language = useLanguage();
  const open = isSessionOpen(session);
  const hours =
    (Date.parse(session.endsAt) - Date.parse(session.startsAt)) / HOUR_MS;
  const params = new URLSearchParams({
    sessionId: session.id,
    date: session.dateIso,
    time: session.startTime,
  });

  const content = (
    <>
      <img
        src={listing.images[0]?.url}
        alt=""
        loading="lazy"
        className={`h-16 w-16 shrink-0 rounded-xl object-cover ${open ? '' : 'opacity-60 grayscale'}`}
      />
      <span className="min-w-0 flex-1">
        <span className="block text-[14px] font-bold">
          {session.startTime} · {formatDuration(hours, language)}
        </span>
        <span className="line-clamp-2 break-words text-[13px] font-medium">
          {listing.title}
        </span>
        <span className="block text-[12px] text-muted-foreground">
          {formatListingPriceLabel(listing, language)} ·{' '}
          <span
            className={
              !open
                ? 'font-bold text-destructive'
                : session.remainingSeats <= 2
                  ? 'font-semibold text-amber-700'
                  : ''
            }
          >
            {formatSeatsLeft(open ? session.remainingSeats : 0, language)}
          </span>
        </span>
      </span>
    </>
  );

  if (!open) {
    return (
      <div className="flex items-center gap-3 rounded-2xl border border-border bg-secondary/70 p-3 text-muted-foreground">
        {content}
      </div>
    );
  }

  return (
    <Link
      to={`${getListingPath(listing.slug, 'book')}?${params.toString()}`}
      state={createListingNavState(origin)}
      className="flex items-center gap-3 rounded-2xl border border-border bg-card p-3 text-foreground transition hover:border-[var(--ink)]/40 active:scale-[0.99]"
    >
      {content}
      <ChevronRight
        size={18}
        aria-hidden="true"
        className="shrink-0 text-muted-foreground"
      />
    </Link>
  );
}
