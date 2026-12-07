import { Link } from 'react-router-dom';
import { ExternalLink, RotateCcw, SearchX, Users } from 'lucide-react';
import { isSupabaseConfigured } from '../../lib/supabase';
import type { HostGuestBooking } from '../../services/hostGuestsService';
import type { Booking, Listing } from '../../types';
import { createListingNavState } from '../../utils/navigation';
import { GuestRowCard } from './GuestRowCard';

interface GuestListSectionProps {
  listing: Listing;
  totalCount: number;
  filteredBookings: Array<Booking | HostGuestBooking>;
  busyBookingId: string | null;
  onAddWalkIn: () => void;
  onResetFilters: () => void;
  onCheckIn: (booking: Booking | HostGuestBooking) => void | Promise<void>;
  onApprove: (booking: HostGuestBooking) => void | Promise<void>;
  onReject: (booking: HostGuestBooking, reason: string) => Promise<boolean>;
  onMarkRefunded: (booking: HostGuestBooking) => void | Promise<void>;
  onViewSlip: (booking: HostGuestBooking) => void | Promise<void>;
  onRequestCancel: (booking: Booking) => void;
}

export function GuestListSection({
  listing,
  totalCount,
  filteredBookings,
  busyBookingId,
  onAddWalkIn,
  onResetFilters,
  onCheckIn,
  onApprove,
  onReject,
  onMarkRefunded,
  onViewSlip,
  onRequestCancel,
}: GuestListSectionProps) {
  return (
    <section aria-label="Guest list">
      {totalCount === 0 ? (
        <div className="rounded-3xl border border-border bg-secondary/45 px-6 py-10 text-center">
          <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-full bg-background text-foreground shadow-2xs">
            <Users size={22} />
          </div>
          <h2 className="gs-title mt-4 text-[28px] text-foreground">
            No guests yet
          </h2>
          <p className="mx-auto mt-2 max-w-[280px] text-[13px] leading-relaxed text-muted-foreground">
            Guests who book on Discover will appear here automatically, or
            add a walk-in guest.
          </p>

          <div className="mt-6 flex flex-col items-center gap-3">
            <button
              type="button"
              onClick={() => onAddWalkIn()}
              className="gs-btn w-full max-w-[280px] bg-brand px-6 text-brand-foreground shadow-sm hover:brightness-[0.98]"
            >
              ADD WALK-IN GUEST
            </button>
            <Link
              to={`/listings/${listing.slug}`}
              state={createListingNavState('/host')}
              className="inline-flex items-center gap-1.5 py-1 text-[13px] font-bold text-foreground underline underline-offset-4 transition hover:opacity-75"
            >
              <span>View on Discover</span>
              <ExternalLink size={13} aria-hidden="true" />
            </Link>
          </div>
        </div>
      ) : filteredBookings.length === 0 ? (
        <div className="rounded-3xl border border-border bg-secondary/45 px-6 py-9 text-center">
          <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-background text-foreground shadow-2xs">
            <SearchX size={20} />
          </div>
          <h2 className="gs-title mt-4 text-[25px] text-foreground">
            No matching guests
          </h2>
          <p className="mx-auto mt-1.5 max-w-[260px] text-[13px] text-muted-foreground">
            Try switching the session date, status tab, or clearing your
            search.
          </p>
          <button
            type="button"
            onClick={onResetFilters}
            className="mt-5 inline-flex items-center justify-center gap-1.5 rounded-full bg-ink px-5 py-2.5 text-[13px] font-bold text-ink-foreground transition hover:opacity-90 active:scale-95"
          >
            <RotateCcw size={14} aria-hidden="true" />
            Reset filters
          </button>
        </div>
      ) : (
        <div className="space-y-3">
          {filteredBookings.map((booking) => (
            <GuestRowCard
              key={booking.id}
              booking={booking}
              isBusy={busyBookingId === booking.id}
              onCheckIn={(b) => void onCheckIn(b)}
              onApprove={(b) => void onApprove(b)}
              onReject={(b, reason) => onReject(b, reason)}
              onMarkRefunded={(b) => void onMarkRefunded(b)}
              onViewSlip={(b) => void onViewSlip(b)}
              onRequestCancel={
                isSupabaseConfigured ? undefined : onRequestCancel
              }
            />
          ))}
        </div>
      )}
    </section>
  );
}
