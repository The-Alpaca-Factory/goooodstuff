import { AlertTriangle, X } from 'lucide-react';
import { formatDateShort, formatPrice } from '../../data/listings';
import type { Booking } from '../../types';

interface HostCancelGuestBookingModalProps {
  booking: Booking;
  onClose: () => void;
  onConfirm: () => void;
}

export function HostCancelGuestBookingModal({
  booking,
  onClose,
  onConfirm,
}: HostCancelGuestBookingModalProps) {
  return (
    <div
      className="fixed inset-0 z-50 flex justify-center"
      role="dialog"
      aria-modal="true"
      aria-label="Cancel and refund guest booking"
    >
      <div className="relative flex h-full w-full max-w-md items-end justify-center p-4 sm:items-center">
        <button
          type="button"
          aria-label="Close modal"
          onClick={onClose}
          className="absolute inset-0 bg-ink/50 backdrop-blur-[2px]"
        />

        <div className="relative z-10 w-full rounded-[28px] bg-background p-6 shadow-2xl">
          <button
            type="button"
            onClick={onClose}
            aria-label="Close"
            className="absolute right-4 top-4 flex h-9 w-9 items-center justify-center rounded-full bg-secondary text-foreground transition hover:bg-border/70 active:scale-95"
          >
            <X size={17} />
          </button>

          <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-destructive/10 text-destructive">
            <AlertTriangle size={22} />
          </div>

          <h2 className="gs-title mt-4 text-[28px] text-foreground">
            Cancel &amp; refund guest?
          </h2>
          <p className="mt-2 text-[14px] leading-relaxed text-muted-foreground">
            Booking{' '}
            <span className="font-mono font-semibold text-foreground">
              {booking.ticketCode}
            </span>{' '}
            for{' '}
            <span className="font-semibold text-foreground">
              {booking.guestName?.trim() || 'Guest'}
            </span>{' '}
            on {formatDateShort(booking.date)} at{' '}
            {booking.time} will be marked cancelled.
          </p>

          <div className="mt-4 rounded-2xl bg-secondary px-4 py-3 text-[13px] text-foreground/85">
            Full refund of{' '}
            <span className="font-bold">
              {formatPrice(booking.totalPrice)}
            </span>{' '}
            will be recorded and their seats released.
          </div>

          <div className="mt-6 flex flex-col gap-2.5">
            <button
              type="button"
              onClick={() => onConfirm()}
              className="gs-btn w-full bg-destructive text-white hover:brightness-95"
            >
              YES, CANCEL &amp; REFUND
            </button>
            <button
              type="button"
              onClick={onClose}
              className="gs-btn w-full border border-border bg-background text-foreground hover:bg-secondary"
            >
              KEEP BOOKING
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
