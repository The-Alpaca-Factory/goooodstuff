import {
  AlertCircle,
  CheckCircle2,
  MapPin,
  RefreshCw,
  RotateCcw,
  Star,
  Ticket,
} from 'lucide-react';
import { Link } from 'react-router-dom';
import { formatDateShort, formatPrice } from '../../data/listings';
import {
  formatBookingPaymentLabel,
  getBookingStatusDisplay,
  isLiveBooking,
  type LiveBooking,
} from '../../services/bookingsService';
import { getGuestCancellationEligibility } from '../../services/cancellationService';
import { createListingNavState } from '../../utils/navigation';
import { canCheckIn } from '../../utils/ticketState';
import { getListingCategoryLabel } from '../../utils/category';
import { CategoryIcon } from '../CategoryIcon';
import { BookingStatusPill } from './BookingStatusPill';
import type { Booking } from '../../types';

interface BookingListCardProps {
  booking: Booking | LiveBooking;
  onCheckIn: (booking: Booking) => void;
  onRequestCancel: (booking: Booking | LiveBooking) => void;
}

export function BookingListCard({
  booking,
  onCheckIn,
  onRequestCancel,
}: BookingListCardProps) {
  const totalPeople = booking.adults + booking.youths;
  const live = isLiveBooking(booking) ? booking : null;
  const isSupabaseBooking = Boolean(live && live.source === 'supabase');
  const statusDisplay = getBookingStatusDisplay(booking);
  const cancelEligibility =
    isSupabaseBooking && live
      ? getGuestCancellationEligibility(live)
      : null;
  const listingHref = booking.activitySlug
    ? `/listings/${booking.activitySlug}`
    : '/discover';

  return (
    <article
      className="rounded-3xl border border-border bg-card p-4 shadow-2xs"
    >
      <div className="flex items-start gap-3.5">
        <Link
          to={listingHref}
          state={createListingNavState('/bookings')}
          className="shrink-0"
        >
          <img
            src={booking.activityImage}
            alt={booking.activityTitle}
            className="h-16 w-16 rounded-2xl object-cover"
          />
        </Link>

        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center justify-between gap-1.5">
            <span className="inline-flex items-center gap-1 rounded-full bg-secondary px-2.5 py-0.5 text-[11px] font-semibold text-foreground">
              <CategoryIcon category={booking.category} size={11} />
              {getListingCategoryLabel(booking)}
            </span>
            <span className="rounded-full bg-secondary px-2.5 py-0.5 font-mono text-[11px] font-bold text-foreground">
              {booking.ticketCode}
            </span>
          </div>

          <Link
            to={listingHref}
            state={createListingNavState('/bookings')}
            className="mt-1.5 block transition hover:opacity-80"
          >
            <h2 className="gs-title text-[22px] leading-[1.08] text-foreground">
              {booking.activityTitle}
            </h2>
          </Link>

          <p className="mt-1 text-[13px] font-semibold text-foreground/85">
            {formatDateShort(booking.date)} · {booking.time} ·{' '}
            {totalPeople} {totalPeople === 1 ? 'person' : 'people'}
          </p>

          {isSupabaseBooking && (
            <div className="mt-1.5">
              <BookingStatusPill booking={booking} />
            </div>
          )}
        </div>
      </div>

      <div className="mt-3.5 flex items-center justify-between gap-3 rounded-2xl bg-secondary/75 px-3.5 py-2.5 text-[12px]">
        <span className="flex min-w-0 items-center gap-1.5 text-muted-foreground">
          <MapPin
            size={13}
            className="shrink-0 text-foreground/70"
            aria-hidden="true"
          />
          <span className="truncate">
            Meet at{' '}
            <strong className="font-semibold text-foreground">
              {booking.meetingPoint}
            </strong>
          </span>
        </span>
        <div className="shrink-0 text-right">
          <span className="block text-[13px] font-bold tabular-nums text-foreground">
            {formatPrice(booking.totalPrice)}
          </span>
          <span className="block text-[10px] font-semibold text-muted-foreground">
            {formatBookingPaymentLabel(booking)}
          </span>
        </div>
      </div>

      {live?.dbStatus === 'rejected' && live.rejectionReason && (
        <div
          role="status"
          className="mt-3 flex items-start gap-2 rounded-2xl border border-destructive/20 bg-destructive/6 px-3.5 py-2.5 text-[12px] leading-relaxed text-destructive"
        >
          <AlertCircle
            size={14}
            className="mt-0.5 shrink-0"
            aria-hidden="true"
          />
          <div className="min-w-0">
            <span className="font-bold">Host note: </span>
            <span className="font-medium text-foreground/85">
              {live.rejectionReason}
            </span>
          </div>
        </div>
      )}

      {live?.dbStatus === 'cancelled_refund_pending' && (
        <div
          role="status"
          className="mt-3 flex items-start gap-2 rounded-2xl border border-amber-300/70 bg-amber-50 px-3.5 py-2.5 text-[12px] leading-relaxed text-amber-950"
        >
          <RefreshCw
            size={14}
            className="mt-0.5 shrink-0 text-amber-700"
            aria-hidden="true"
          />
          <span>
            Host notified to transfer your PromptPay refund
          </span>
        </div>
      )}

      {live?.dbStatus === 'refunded' && (
        <div
          role="status"
          className="mt-3 flex items-start gap-2 rounded-2xl border border-success/25 bg-success/8 px-3.5 py-2.5 text-[12px] font-medium leading-relaxed text-success-foreground"
        >
          <CheckCircle2
            size={14}
            className="mt-0.5 shrink-0"
            aria-hidden="true"
          />
          <span>PromptPay refund confirmed by the Host</span>
        </div>
      )}

      {booking.status === 'upcoming' && (
        <div className="mt-3.5 space-y-2">
          <div className="flex items-center gap-2">
            <Link
              to={`/booking/${booking.id}/ticket`}
              className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-2xl bg-ink px-3.5 py-2.5 text-[13px] font-bold text-ink-foreground transition hover:opacity-90 active:scale-[0.98]"
            >
              <Ticket size={14} aria-hidden="true" />
              {statusDisplay.isTicketIssued
                ? 'View Ticket'
                : 'View Status'}
            </Link>

            {isSupabaseBooking && cancelEligibility?.canCancel && (
              <button
                type="button"
                onClick={() => onRequestCancel(booking)}
                aria-label={`Cancel ${booking.activityTitle}`}
                className="inline-flex items-center justify-center rounded-2xl border border-border px-3.5 py-2.5 text-[13px] font-semibold text-muted-foreground transition hover:border-destructive/30 hover:bg-destructive/5 hover:text-destructive active:scale-[0.98]"
              >
                Cancel
              </button>
            )}

            {!isSupabaseBooking && (
              <>
                {canCheckIn(booking, isSupabaseBooking) && (
                  <button
                    type="button"
                    onClick={() => onCheckIn(booking)}
                    className="inline-flex items-center justify-center gap-1.5 rounded-2xl bg-brand/25 px-3.5 py-2.5 text-[13px] font-bold text-brand-foreground transition hover:bg-brand/35 active:scale-[0.98]"
                  >
                    <CheckCircle2 size={14} aria-hidden="true" />
                    Check In
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => onRequestCancel(booking)}
                  aria-label={`Cancel ${booking.activityTitle}`}
                  className="inline-flex items-center justify-center rounded-2xl border border-border px-3 py-2.5 text-[13px] font-semibold text-muted-foreground transition hover:border-destructive/30 hover:bg-destructive/5 hover:text-destructive active:scale-[0.98]"
                >
                  Cancel
                </button>
              </>
            )}
          </div>

          {isSupabaseBooking &&
            cancelEligibility &&
            !cancelEligibility.canCancel &&
            cancelEligibility.reasonLabel && (
              <p className="px-1 text-[11px] font-medium text-muted-foreground">
                {cancelEligibility.reasonLabel}
              </p>
            )}
        </div>
      )}

      {booking.status === 'completed' && (
        <div className="mt-3.5 space-y-2">
          <div className="flex items-center gap-2">
            <Link
              to={`/booking/${booking.id}/ticket`}
              className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-2xl border border-border bg-background px-3.5 py-2.5 text-[13px] font-bold text-foreground transition hover:bg-secondary active:scale-[0.98]"
            >
              <Ticket size={14} aria-hidden="true" />
              View Ticket
            </Link>
            {booking.activitySlug && (
              <Link
                to={`/listings/${booking.activitySlug}/book`}
                state={createListingNavState('/bookings')}
                className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-2xl bg-ink px-3.5 py-2.5 text-[13px] font-bold text-ink-foreground transition hover:opacity-90 active:scale-[0.98]"
              >
                <RotateCcw size={14} aria-hidden="true" />
                Book Again
              </Link>
            )}
          </div>
          {booking.activitySlug && (
            <Link
              to={`/listings/${booking.activitySlug}`}
              state={createListingNavState('/bookings')}
              className="inline-flex w-full items-center justify-center gap-1.5 rounded-2xl bg-brand/20 px-3.5 py-2 text-[12px] font-bold text-brand-foreground transition hover:bg-brand/30 active:scale-[0.98]"
            >
              <Star size={13} aria-hidden="true" />
              Leave a Review
            </Link>
          )}
        </div>
      )}

      {booking.status === 'cancelled' && (
        <div className="mt-3.5 flex items-center justify-between gap-2">
          {!isSupabaseBooking ? (
            <BookingStatusPill booking={booking} />
          ) : (
            <Link
              to={`/booking/${booking.id}/ticket`}
              className="inline-flex items-center justify-center gap-1.5 rounded-2xl border border-border bg-background px-3.5 py-2.5 text-[13px] font-bold text-foreground transition hover:bg-secondary active:scale-[0.98]"
            >
              Details
            </Link>
          )}
          {booking.activitySlug && (
            <Link
              to={`/listings/${booking.activitySlug}/book`}
              state={createListingNavState('/bookings')}
              className={`inline-flex items-center justify-center gap-1.5 rounded-2xl px-4 py-2.5 text-[13px] font-bold transition active:scale-[0.98] ${
                live?.dbStatus === 'rejected'
                  ? 'flex-1 bg-brand text-brand-foreground shadow-2xs hover:brightness-[0.97]'
                  : 'bg-ink text-ink-foreground hover:opacity-90'
              }`}
            >
              <RotateCcw size={13} aria-hidden="true" />
              Book Again
            </Link>
          )}
        </div>
      )}
    </article>
  );
}
