import { createApiClient, readSuccess } from './notificationApi';
import type { DbClient } from './supabase';

// Recipients resolve server-side in the Worker, so Guests never see the Host's email
export type BookingLifecycleEvent =
  | 'slip_uploaded'
  | 'booking_approved'
  | 'booking_rejected'
  | 'guest_cancelled'
  | 'session_cancelled'
  | 'booking_refunded'
  | 'slip_overdue';

export interface NotifiableBooking {
  id: string;
  ticket_code: string;
  guest_name: string;
  guest_contact?: string | null;
  adults: number;
  youths: number;
  total: number;
  rejection_reason?: string | null;
  cancel_reason?: string | null;
}

export type BookingNotifier = (
  event: BookingLifecycleEvent,
  booking: NotifiableBooking,
) => Promise<void>;

// Worker adapter: the Worker builds and sends the email
export function createWorkerNotifier(client: DbClient): BookingNotifier {
  const api = createApiClient(client);
  return async (event, booking) => {
    await readSuccess(
      await api.api.notify['booking-lifecycle'].$post({
        json: { event, bookingId: booking.id },
      }),
    );
  };
}

// null turns notifying off; undefined means the Worker adapter, when a client exists
export function resolveNotifier(
  client: DbClient | null,
  notifier: BookingNotifier | null | undefined,
): BookingNotifier | null {
  if (notifier !== undefined) return notifier;
  return client ? createWorkerNotifier(client) : null;
}
