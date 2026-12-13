import type {
  BookingLifecycleEvent,
  BookingNotifier,
  NotifiableBooking,
} from '../../../src/lib/bookingNotifications';

export interface RecordedNotification {
  event: BookingLifecycleEvent;
  booking: NotifiableBooking;
}

// In-memory adapter: records the events a service sends instead of calling the Worker
export function createInMemoryNotifier() {
  const sent: RecordedNotification[] = [];
  const notifier: BookingNotifier = async (event, booking) => {
    sent.push({ event, booking });
  };
  return { notifier, sent };
}
