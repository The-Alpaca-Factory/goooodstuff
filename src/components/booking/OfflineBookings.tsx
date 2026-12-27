import { useLanguage } from '../../i18n/useLanguage';
import { Link } from 'react-router-dom';
import { CloudOff, MapPin, Phone, Ticket } from 'lucide-react';
import type { OfflineBooking } from '../../lib/offlineBookings';
import { formatSavedCopyLabel } from '../../utils/offlineCopy';
import {
  formatDateShort,
  formatPartySummary,
} from '../../../shared/utils/format';
import { extractBangkokDateAndTime } from '../../../shared/data/listings';
import { getBookingStatusDisplay } from '../../services/bookingDisplay';
import { fromOfflineBooking } from '../../services/offlineBookingsSync';
import { useBookingTranslation } from '../../i18n/useBookingTranslation';
import { useNeighborhoodLabel } from '../../i18n/useLabels';
import { filledText } from './bookingText';

export function OfflineCopyNotice({ savedAt }: { savedAt: number }) {
  const language = useLanguage();
  return (
    <p
      data-testid="offline-copy-notice"
      role="status"
      className="mb-3 flex items-center gap-2 rounded-2xl border border-border bg-card px-3.5 py-2.5 text-[12px] font-semibold text-foreground"
    >
      <CloudOff size={14} className="shrink-0" aria-hidden="true" />
      <span>{formatSavedCopyLabel(savedAt, language)}</span>
    </p>
  );
}

// Safe to open from a saved copy: only an https link is kept
function safeMapUrl(url: string | null): string | null {
  return url && /^https:\/\//i.test(url) ? url : null;
}

export function OfflineTicketInfo({ booking }: { booking: OfflineBooking }) {
  const mapUrl = safeMapUrl(booking.mapUrl);
  const { t } = useBookingTranslation();
  return (
    <div className="mt-4 space-y-2.5">
      <OfflineCopyNotice savedAt={booking.savedAt} />
      {(mapUrl || booking.hostContact) && (
        <div className="space-y-2 rounded-2xl border border-border bg-card px-4 py-3 text-[13px] text-foreground">
          {mapUrl && (
            <a
              href={mapUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="flex items-center gap-2 font-semibold underline-offset-2 hover:underline"
            >
              <MapPin size={14} aria-hidden="true" />
              {t('ticket.savedMap')}
            </a>
          )}
          {booking.hostContact && (
            <p className="flex items-start gap-2">
              <Phone size={14} className="mt-0.5 shrink-0" aria-hidden="true" />
              <span>
                <span className="block text-[11px] font-bold uppercase tracking-wider text-muted-foreground">
                  {t('ticket.hostContact')}
                </span>
                <span data-testid="offline-host-contact" className="break-all">
                  {booking.hostContact}
                </span>
              </span>
            </p>
          )}
        </div>
      )}
    </div>
  );
}

export function OfflineBookingCard({ booking }: { booking: OfflineBooking }) {
  const language = useLanguage();
  const { t } = useBookingTranslation();
  const neighborhoodLabel = useNeighborhoodLabel();
  const live = fromOfflineBooking(booking);
  const status = getBookingStatusDisplay(live);
  const start = extractBangkokDateAndTime(booking.startsAt);
  return (
    <article className="rounded-3xl border border-border bg-card p-4 shadow-2xs">
      <div className="flex items-start justify-between gap-2">
        <h2 className="gs-title text-[20px] leading-tight text-foreground">
          {filledText(t, 'listingTitle', booking.activityTitle)}
        </h2>
        <span className="shrink-0 rounded-full bg-secondary px-2.5 py-0.5 font-mono text-[11px] font-bold text-foreground">
          {booking.ticketCode}
        </span>
      </div>
      <p className="mt-1 text-[12px] font-semibold text-muted-foreground">
        {t(`statusShort.${status.code}`)}
      </p>
      <p className="mt-2 text-[13px] font-medium text-foreground">
        {formatDateShort(start.dateIso, language)} · {start.time} ·{' '}
        {formatPartySummary(live, language)}
      </p>
      <p className="mt-1 flex items-center gap-1.5 text-[12px] text-muted-foreground">
        <MapPin size={12} aria-hidden="true" />
        {filledText(t, 'area', neighborhoodLabel(booking.meetingPoint))} ·{' '}
        {filledText(t, 'area', neighborhoodLabel(booking.neighborhood))}
      </p>
      <Link
        to={`/booking/${booking.id}/ticket`}
        className="gs-btn mt-3 w-full gap-1.5 bg-ink px-6 text-ink-foreground"
      >
        <Ticket size={15} aria-hidden="true" />
        {t('ticket.open')}
      </Link>
    </article>
  );
}
