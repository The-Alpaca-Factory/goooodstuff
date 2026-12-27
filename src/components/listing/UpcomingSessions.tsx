import { useLanguage } from '../../i18n/useLanguage';
import { CalendarDays, ChevronRight } from 'lucide-react';
import { Link } from 'react-router-dom';
import { formatDateShort } from '../../../shared/utils/format';
import { beginSignIn } from '../../checkout/checkout';
import {
  createListingNavState,
  withOriginParam,
  type ListingOrigin,
} from '../../../shared/utils/navigation';
import type { Listing } from '../../../shared/types';
import { useListingTranslation } from '../../i18n/useListingTranslation';

interface UpcomingSessionsProps {
  sessions: NonNullable<Listing['sessions']>;
  bookPath: string;
  origin: ListingOrigin;
  requiresSignIn?: boolean;
  readOnly?: boolean;
}

export function UpcomingSessions({
  sessions,
  bookPath,
  origin,
  requiresSignIn = false,
  readOnly = false,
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

          const signIn = beginSignIn(withOriginParam(sessionBookUrl, origin));

          return isFull || readOnly ? (
            <div
              key={session.id}
              className={`flex items-center justify-between gap-3 rounded-xl px-3.5 py-2.5 ${
                isFull ? 'bg-secondary/70 opacity-70' : 'border border-border'
              }`}
            >
              <div>
                <p className="text-[13px] font-bold text-foreground">
                  {formatDateShort(session.dateIso, language)}
                </p>
                <p className="text-[12px] text-muted-foreground">
                  {session.startTime} – {session.endTime}
                </p>
              </div>
              {isFull ? (
                <span className="rounded-full bg-destructive/10 px-2.5 py-1 text-[11px] font-bold text-destructive">
                  {t('sessions.soldOut')}
                </span>
              ) : (
                <span className="text-[11px] font-bold text-muted-foreground">
                  {t('sessions.seatsLeft', {
                    count: session.remainingSeats,
                    remaining: session.remainingSeats,
                    capacity: session.capacity,
                  })}
                </span>
              )}
            </div>
          ) : (
            <Link
              key={session.id}
              to={requiresSignIn ? signIn.to : sessionBookUrl}
              state={
                requiresSignIn ? signIn.state : createListingNavState(origin)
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
