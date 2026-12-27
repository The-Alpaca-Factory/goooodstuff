const notifications = {
  markAllRead: 'Mark all as read',
  loading: 'Loading notifications...',
  loadFailed: 'We could not load your notifications.',
  emptyTitle: 'No notifications yet',
  emptyBody: 'New Bookings and Studio updates show up here.',
  missing: 'This item is no longer available.',
  markOneFailed: 'Could not mark the notification as read. Please try again.',
  markAllFailed: 'Could not mark all notifications as read. Please try again.',
  fallback: 'You have a new notification',
  events: {
    slip_uploaded: 'New Transfer Slip to check',
    guest_cancelled: 'A Guest cancelled a Booking',
    host_approved: 'Your Studio was approved',
    host_rejected: 'Your Studio was not approved',
    booking_approved: 'Your Booking was approved',
    booking_rejected: 'Your Booking was not approved',
    session_cancelled: 'The Host cancelled a Session you booked',
    booking_refunded: 'Your Booking was refunded',
  },
} as const;

export default notifications;
