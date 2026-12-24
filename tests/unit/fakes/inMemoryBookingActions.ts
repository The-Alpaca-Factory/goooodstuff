import { selectedOptionsKey } from '../../../src/utils/bookingOptions';
import type {
  BookingActions,
  BookingResult,
  CreatePaidBookingInput,
  CreatePaidBookingOutcome,
} from '../../../src/services/bookingActions';
import type {
  BookingAttempt,
  CreateFreeBookingParams,
  DbBookingRow,
  DbBookingStatus,
} from '../../../src/services/bookingsService';
import type { AddHostWalkInGuestParams } from '../../../src/services/hostGuestsService';

export interface FakeSession {
  id: string;
  capacity: number;
  bookedSeats?: number;
  startsAt?: string;
  unitPrice?: number;
  youthPrice?: number;
  cancelled?: boolean;
}

interface FakeOptions {
  sessions: FakeSession[];
  now?: () => number;
}

// Mirrors the Booking RPCs: Seats stay within Capacity, and Booking Status moves only along docs/domain-model.md
export class InMemoryBookingActions implements BookingActions {
  readonly bookings = new Map<string, DbBookingRow>();
  readonly sessions = new Map<string, Required<FakeSession>>();
  private counter = 0;
  private readonly now: () => number;

  constructor({ sessions, now = Date.now }: FakeOptions) {
    this.now = now;
    for (const s of sessions) {
      this.sessions.set(s.id, {
        bookedSeats: 0,
        startsAt: new Date(now() + 7 * 24 * 3600 * 1000).toISOString(),
        unitPrice: 0,
        youthPrice: 0,
        cancelled: false,
        ...s,
      });
    }
  }

  remainingSeats(sessionId: string): number {
    const s = this.sessions.get(sessionId);
    return s ? s.capacity - s.bookedSeats : 0;
  }

  async createFree(params: CreateFreeBookingParams): Promise<BookingResult> {
    return this.insert(params, {
      status: 'confirmed',
      paymentMethod: 'free',
      isWalkIn: false,
      priced: false,
    });
  }

  async createPaid(
    input: CreatePaidBookingInput,
  ): Promise<CreatePaidBookingOutcome> {
    const { booking, error } = this.insert(input, {
      status: 'pending_verification',
      paymentMethod: 'promptpay',
      isWalkIn: false,
      priced: true,
    });
    return {
      booking,
      error,
      failedAt: error ? 'create' : null,
      slipCheckQueued: false,
    };
  }

  async findExisting(
    userId: string,
    attempt: BookingAttempt,
  ): Promise<BookingResult> {
    const since = Date.parse(attempt.startedAt);
    const booking =
      [...this.bookings.values()].find(
        (b) =>
          b.guest_user_id === userId &&
          b.session_id === attempt.sessionId &&
          b.adults === attempt.adults &&
          b.youths === attempt.youths &&
          b.payment_method === attempt.paymentMethod &&
          selectedOptionsKey(b.selected_options) ===
            selectedOptionsKey(attempt.selectedOptions) &&
          Date.parse(b.created_at) >= since,
      ) ?? null;
    return { booking, error: null };
  }

  async cancel(bookingId: string): Promise<BookingResult> {
    const booking = this.bookings.get(bookingId);
    if (!booking) return fail('Booking not found');
    if (
      booking.status !== 'pending_verification' &&
      booking.status !== 'confirmed'
    ) {
      return fail(
        `Only upcoming bookings can be cancelled (current status: ${booking.status})`,
      );
    }
    if (booking.cancellation_policy_snapshot !== 'free_24h') {
      return fail(
        'This booking is non-refundable under its cancellation policy',
      );
    }
    const session = this.sessions.get(booking.session_id);
    if (session && Date.parse(session.startsAt) <= this.now() + DAY_MS) {
      return fail(
        'Free cancellation is only available more than 24 hours before the session starts',
      );
    }
    if (session) session.bookedSeats -= booking.seat_count;
    return this.update(booking, {
      status: booking.total > 0 ? 'cancelled_refund_pending' : 'cancelled',
      cancelled_at: new Date(this.now()).toISOString(),
    });
  }

  async checkIn(bookingId: string): Promise<BookingResult> {
    const booking = this.bookings.get(bookingId);
    if (!booking) return fail('Booking not found');
    if (booking.status !== 'confirmed') {
      return fail(
        `Only confirmed bookings can be checked in (current status: ${booking.status})`,
      );
    }
    return this.update(booking, {
      status: 'checked_in',
      checked_in_at: new Date(this.now()).toISOString(),
    });
  }

  async addWalkIn(params: AddHostWalkInGuestParams): Promise<BookingResult> {
    return this.insert(params, {
      status: params.checkInNow ? 'checked_in' : 'confirmed',
      paymentMethod: 'walk_in',
      isWalkIn: true,
      priced: true,
    });
  }

  private insert(
    params: {
      sessionId: string;
      adults: number;
      youths: number;
      guestName: string;
      guestContact?: string;
      guestNote?: string | null;
    },
    opts: {
      status: DbBookingStatus;
      paymentMethod: DbBookingRow['payment_method'];
      isWalkIn: boolean;
      priced: boolean;
    },
  ): BookingResult {
    const session = this.sessions.get(params.sessionId);
    if (!session) return fail('Session not found');
    if (session.cancelled) return fail('Session is cancelled');
    const seats = params.adults + params.youths;
    if (params.adults < 0 || params.youths < 0 || seats < 1) {
      return fail('At least one seat is required');
    }
    if (session.bookedSeats + seats > session.capacity) {
      return fail('Not enough seats remaining');
    }

    session.bookedSeats += seats;
    const id = `booking-${++this.counter}`;
    const total = opts.priced
      ? params.adults * session.unitPrice + params.youths * session.youthPrice
      : 0;
    const nowIso = new Date(this.now()).toISOString();
    const booking = {
      id,
      ticket_code: `GS-${10000 + this.counter}`,
      session_id: session.id,
      listing_id: 'listing-1',
      studio_id: 'studio-1',
      guest_user_id: opts.isWalkIn ? null : 'guest-1',
      guest_name: params.guestName.trim(),
      guest_contact: params.guestContact?.trim() ?? '',
      guest_note: params.guestNote ?? null,
      adults: params.adults,
      youths: params.youths,
      seat_count: seats,
      unit_price_snapshot: session.unitPrice,
      youth_price_snapshot: session.youthPrice,
      subtotal: total,
      total,
      cancellation_policy_snapshot: 'free_24h',
      payment_method: opts.paymentMethod,
      transfer_slip_path: null,
      rejection_reason: null,
      is_walk_in: opts.isWalkIn,
      status: opts.status,
      checked_in_at: opts.status === 'checked_in' ? nowIso : null,
      cancelled_at: null,
      refunded_at: null,
      created_at: nowIso,
      updated_at: nowIso,
    } satisfies DbBookingRow;
    this.bookings.set(id, booking);
    return { booking, error: null };
  }

  private update(
    booking: DbBookingRow,
    patch: Partial<DbBookingRow>,
  ): BookingResult {
    const updated = {
      ...booking,
      ...patch,
      updated_at: new Date(this.now()).toISOString(),
    };
    this.bookings.set(booking.id, updated);
    return { booking: updated, error: null };
  }
}

const DAY_MS = 24 * 3600 * 1000;

function fail(error: string): BookingResult {
  return { booking: null, error };
}
