import { extractBangkokDateAndTime } from '../../shared/data/listings';
import {
  OFFLINE_RETENTION_MS,
  isOfflineStatus,
  offlineBookings,
  type OfflineBooking,
  type OfflineBookingsStore,
} from '../lib/offlineBookings';
import { isSessionOfAnother } from '../lib/ownRead';
import { supabase } from '../lib/supabase';
import { fetchBookingHostContact, type LiveBooking } from './bookingsService';

type LoadHostContact = (
  bookingId: string,
  userId: string,
) => Promise<{ hostContact: string | null; error: string | null }>;

// Asks the client, not storage: with storage blocked only the client knows that the session ended
const loadOwnHostContact: LoadHostContact = async (bookingId, userId) => {
  const { data } = await supabase.auth.getSession();
  return data.session?.user.id === userId
    ? fetchBookingHostContact(bookingId)
    : { hostContact: null, error: 'No session' };
};

// Only what the Ticket page shows: see the field list in src/lib/offlineBookings.ts
export function toOfflineBooking(
  booking: LiveBooking,
  hostContact: string | null,
  savedAt: number,
): OfflineBooking | null {
  if (booking.source !== 'supabase' || !isOfflineStatus(booking.dbStatus)) {
    return null;
  }
  return {
    id: booking.id,
    ticketCode: booking.ticketCode,
    dbStatus: booking.dbStatus,
    activitySlug: booking.activitySlug,
    activityTitle: booking.activityTitle,
    activityImage: booking.activityImage,
    category: booking.category,
    ...(booking.customCategoryLabel
      ? { customCategoryLabel: booking.customCategoryLabel }
      : {}),
    neighborhood: booking.neighborhood,
    meetingPoint: booking.meetingPoint,
    mapUrl: booking.mapUrl ?? null,
    hostName: booking.hostName,
    hostContact,
    durationLabel: booking.durationLabel,
    startsAt: booking.startsAt,
    endsAt: booking.endsAt,
    adults: booking.adults,
    youths: booking.youths,
    ...(booking.selectedOptions && booking.selectedOptions.length > 0
      ? { selectedOptions: booking.selectedOptions }
      : {}),
    savedAt,
  };
}

// A Booking shaped for TicketCard: the fields the copy does not hold stay empty
export function fromOfflineBooking(saved: OfflineBooking): LiveBooking {
  const start = extractBangkokDateAndTime(saved.startsAt);
  return {
    id: saved.id,
    ticketCode: saved.ticketCode,
    activitySlug: saved.activitySlug,
    activityTitle: saved.activityTitle,
    activityImage: saved.activityImage,
    category: saved.category,
    customCategoryLabel: saved.customCategoryLabel,
    neighborhood: saved.neighborhood,
    meetingPoint: saved.meetingPoint,
    mapUrl: saved.mapUrl,
    hostName: saved.hostName,
    date: start.dateIso,
    time: start.time,
    durationLabel: saved.durationLabel,
    adults: saved.adults,
    youths: saved.youths,
    ...(saved.selectedOptions && saved.selectedOptions.length > 0
      ? { selectedOptions: saved.selectedOptions }
      : {}),
    unitAdultPrice: 0,
    unitYouthPrice: 0,
    totalPrice: 0,
    guestName: '',
    paymentMethod: 'promptpay',
    status: 'upcoming',
    createdAt: new Date(saved.savedAt).toISOString(),
    source: 'supabase',
    sessionId: '',
    listingId: '',
    studioId: '',
    startsAt: saved.startsAt,
    endsAt: saved.endsAt,
    dbStatus: saved.dbStatus,
    dbPaymentMethod: 'promptpay',
    cancellationPolicySnapshot: 'non_refundable',
  };
}

const CONTACT_REFRESH_MS = 5 * 60 * 1000;
const contactReadAt = new Map<string, number>();

export function resetHostContactThrottle(): void {
  contactReadAt.clear();
}

// Host Contact is read for each saved Booking; a failed read keeps the contact that the copy already held
async function withHostContacts(
  userId: string,
  bookings: LiveBooking[],
  store: OfflineBookingsStore,
  loadContact: LoadHostContact,
  now: number,
): Promise<OfflineBooking[]> {
  const previous = new Map(
    ((await store.read(userId))?.bookings ?? []).map((b) => [b.id, b]),
  );
  const saved = await Promise.all(
    bookings.map(async (booking) => {
      if (booking.source !== 'supabase' || !isOfflineStatus(booking.dbStatus)) {
        return null;
      }
      // The store drops it anyway: do not ask for a contact nobody will read
      if (Date.parse(booking.endsAt) + OFFLINE_RETENTION_MS < now) return null;
      const known = previous.get(booking.id)?.hostContact ?? null;
      let contact = known;
      // The Ticket page reads the Booking every few seconds while a Slip Check runs: do not ask for the contact each time
      const recent =
        now - (contactReadAt.get(booking.id) ?? 0) < CONTACT_REFRESH_MS;
      if (!recent) {
        try {
          const read = await loadContact(booking.id, userId);
          // Another User's session answers for its own access, so keep the owner's contact
          if (!read.error && !isSessionOfAnother(userId)) {
            contact = read.hostContact;
            contactReadAt.set(booking.id, now);
          }
        } catch {
          // keep the earlier contact
        }
      }
      return toOfflineBooking(booking, contact, now);
    }),
  );
  return saved.filter((b): b is OfflineBooking => b !== null);
}

// Both functions run after a successful online read, never block it and never throw.
export async function saveBookingListOffline(
  userId: string,
  bookings: LiveBooking[],
  store: OfflineBookingsStore = offlineBookings,
  loadContact: LoadHostContact = loadOwnHostContact,
  now: () => number = Date.now,
): Promise<void> {
  try {
    const saved = await withHostContacts(
      userId,
      bookings,
      store,
      loadContact,
      now(),
    );
    await store.replaceAll(userId, saved);
  } catch {
    // The copy is a bonus: the online page does not depend on it
  }
}

export async function saveBookingOffline(
  userId: string,
  bookingId: string,
  booking: LiveBooking | null,
  store: OfflineBookingsStore = offlineBookings,
  loadContact: LoadHostContact = loadOwnHostContact,
  now: () => number = Date.now,
): Promise<void> {
  try {
    const [saved] = booking
      ? await withHostContacts(userId, [booking], store, loadContact, now())
      : [];
    await store.applyOne(userId, bookingId, saved ?? null);
  } catch {
    // The copy is a bonus: the online page does not depend on it
  }
}
