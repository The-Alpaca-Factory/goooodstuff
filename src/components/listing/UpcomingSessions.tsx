import { useLanguage } from '../../i18n/useLanguage';
import { CalendarDays, ChevronRight } from 'lucide-react';
import { Link } from 'react-router-dom';
import { formatDateShort } from '../../utils/format';
import { beginSignIn } from '../../checkout/checkout';
import {
  createListingNavState,
  type ListingOrigin,
} from '../../utils/navigation';
import type { Listing } from '../../types';
import { useListingTranslation } from '../../i18n/useListingTranslation';

interface UpcomingSessionsProps {
  sessions: NonNullable<Listing['sessions']>;
  bookPath: string;
  origin: ListingOrigin;
  requiresSignIn?: boolean;
}

export function UpcomingSessions({
  sessions,
  bookPath,
  origin,
  requiresSignIn = false,
}: UpcomingSessionsProps) {
  const { t } = useListingTranslation();
  const language = useLanguage();
  return (
    <section
      aria-label={t('sessions.title')}
      className="rounded-2xl border border-border bg-card p-4"
    >
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-1.5">
          <CalendarDays
            size={15}
            className="text-foreground"
            aria-hidden="true"
          />
          <h2 className="text-[14px] font-bold text-foreground">
            {t('sessions.title')}
          </h2>
        </div>
        <span className="text-[11px] font-semibold text-muted-foreground">
          {t('sessions.timezone')}
        </span>
      </div>

      <div className="mt-3 space-y-2">
        {sessions.slice(0, 4).map((session) => {
          const isFull =
            session.status === 'full' || session.remainingSeats <= 0;
          const sessionBookUrl = `${bookPath}?date=${encodeURIComponent(
            session.dateIso,
          )}&time=${encodeURIComponent(session.startTime)}`;

          return isFull ? (
            <div
              key={session.id}
              className="flex items-center justify-between gap-3 rounded-xl bg-secondary/70 px-3.5 py-2.5 opacity-70"
            >
              <div>
                <p className="text-[13px] font-bold text-foreground">
                  {formatDateShort(session.dateIso, language)}
                </p>
                <p className="text-[12px] text-muted-foreground">
                  {session.startTime} – {session.endTime}
                </p>
              </div>
              <span className="rounded-full bg-destructive/10 px-2.5 py-1 text-[11px] font-bold text-destructive">
                {t('sessions.soldOut')}
              </span>
            </div>
          ) : (
            <Link
              key={session.id}
              to={
                requiresSignIn ? beginSignIn(sessionBookUrl).to : sessionBookUrl
              }
              state={
                requiresSignIn
                  ? beginSignIn(sessionBookUrl).state
                  : createListingNavState(origin)
              }
              className="flex items-center justify-between gap-3 rounded-xl border border-border bg-white px-3.5 py-2.5 transition hover:border-[var(--ink)]/40 active:scale-[0.99]"
            >
              <div>
                <p className="text-[13px] font-bold text-foreground">
                  {formatDateShort(session.dateIso, language)}
                </p>
                <p className="text-[12px] text-muted-foreground">
                  {session.startTime} – {session.endTime}
                </p>
              </div>
              <span className="inline-flex items-center gap-1.5 rounded-full bg-brand/20 px-2.5 py-1 text-[11px] font-bold text-foreground">
                <span>
                  {t('sessions.seatsLeft', {
                    count: session.remainingSeats,
                    remaining: session.remainingSeats,
                    capacity: session.capacity,
                  })}
                </span>
                <ChevronRight size={13} />
              </span>
            </Link>
          );
        })}
      </div>
    </section>
  );
}
