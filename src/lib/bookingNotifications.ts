import type { SupabaseClient } from '@supabase/supabase-js';
import {
  createResendEmailTransport,
  type EmailMessage,
  type EmailTransport,
} from './emailTransport';

// Recipients resolve server-side in the Edge Function, so Guests never see the Host's email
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

export interface BookingNotificationContext {
  hostEmail?: string | null;
  guestEmail?: string | null;
  guestContact?: string | null;
  listingTitle: string;
  listingSlug?: string | null;
  studioName?: string | null;
  sessionDateLabel?: string | null;
  sessionTimeLabel?: string | null;
  meetingPoint?: string | null;
  rejectionReason?: string | null;
  cancelReason?: string | null;
}

export type BookingNotifier = (
  event: BookingLifecycleEvent,
  booking: NotifiableBooking,
) => Promise<void>;

export function createEdgeFunctionNotifier(
  client: SupabaseClient,
): BookingNotifier {
  return async (event, booking) => {
    const { data, error } = await client.functions.invoke(
      'notify-booking-lifecycle',
      {
        body: {
          event,
          bookingId: booking.id,
          ...(booking.rejection_reason
            ? { rejectionReason: booking.rejection_reason }
            : {}),
          ...(booking.cancel_reason
            ? { cancelReason: booking.cancel_reason }
            : {}),
        },
      },
    );
    if (error) {
      throw new Error(error.message);
    }
    if (
      data &&
      typeof data === 'object' &&
      (data as { ok?: boolean }).ok === false
    ) {
      throw new Error(
        (data as { error?: string }).error ?? 'Notification failed',
      );
    }
  };
}

function escapeHtml(value: string): string {
  return value
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;');
}

function formatSeatsSummary(adults: number, youths: number): string {
  const parts: string[] = [];
  if (adults > 0) {
    parts.push(`${adults} adult${adults === 1 ? '' : 's'}`);
  }
  if (youths > 0) {
    parts.push(`${youths} youth${youths === 1 ? '' : 's'}`);
  }
  return parts.length > 0 ? parts.join(' + ') : '1 seat';
}

export function buildSlipUploadedHostEmail(
  booking: NotifiableBooking,
  context: { hostEmail: string; listingTitle: string },
): EmailMessage {
  const subject = `New Transfer Slip to review · ${context.listingTitle}`;
  const total = `฿${booking.total.toLocaleString('en-US')}`;
  const text = `${booking.guest_name} uploaded a PromptPay Transfer Slip (${total}, ticket ${booking.ticket_code}). Their seats are held until you approve or reject it.`;
  return {
    to: context.hostEmail,
    subject,
    text,
    html: `<p>${escapeHtml(text)}</p>`,
    tags: [{ name: 'event', value: 'slip_uploaded' }],
  };
}

export function buildBookingApprovedGuestEmail(
  booking: NotifiableBooking,
  context: {
    guestEmail: string;
    listingTitle: string;
    studioName?: string | null;
    sessionDateLabel?: string | null;
    sessionTimeLabel?: string | null;
    meetingPoint?: string | null;
  },
): EmailMessage {
  const subject = `Your booking is confirmed · ${context.listingTitle}`;
  const total = `฿${booking.total.toLocaleString('en-US')}`;
  const seats = formatSeatsSummary(booking.adults, booking.youths);
  const studioLabel = context.studioName?.trim() || 'Your host';
  const sessionBits = [context.sessionDateLabel, context.sessionTimeLabel]
    .filter(Boolean)
    .join(' at ');

  const lines = [
    `${studioLabel} verified your Transfer Slip for ${context.listingTitle}.`,
    `Ticket code: ${booking.ticket_code}`,
    ...(sessionBits ? [`Session: ${sessionBits}`] : []),
    ...(context.meetingPoint ? [`Meeting point: ${context.meetingPoint}`] : []),
    `Guests: ${seats}`,
    `Total: ${total}`,
    'Show your Ticket QR code when you arrive.',
  ];
  const text = lines.join('\n');
  const html = `<div>${lines.map((line) => `<p>${escapeHtml(line)}</p>`).join('')}</div>`;

  return {
    to: context.guestEmail,
    subject,
    text,
    html,
    tags: [{ name: 'event', value: 'booking_approved' }],
  };
}

export function buildBookingRejectedGuestEmail(
  booking: NotifiableBooking,
  context: {
    guestEmail: string;
    listingTitle: string;
    listingSlug?: string | null;
    studioName?: string | null;
    rejectionReason?: string | null;
  },
): EmailMessage {
  const subject = `Transfer Slip rejected · ${context.listingTitle}`;
  const studioLabel = context.studioName?.trim() || 'The host';
  const reason = (
    context.rejectionReason ??
    booking.rejection_reason ??
    ''
  ).trim();
  const bookAgainPath = context.listingSlug
    ? `/listings/${context.listingSlug}/book`
    : null;

  const lines = [
    `${studioLabel} could not verify your Transfer Slip for ${context.listingTitle} (booking ${booking.ticket_code}).`,
    ...(reason ? [`Reason: ${reason}`] : []),
    'Your held seats have been released.',
    ...(bookAgainPath
      ? [`Book Again: ${bookAgainPath}`]
      : ['You can submit a new booking from the listing page.']),
  ];
  const text = lines.join('\n');
  const html = `<div>${lines.map((line) => `<p>${escapeHtml(line)}</p>`).join('')}</div>`;

  return {
    to: context.guestEmail,
    subject,
    text,
    html,
    tags: [{ name: 'event', value: 'booking_rejected' }],
  };
}

export function buildSlipOverdueHostEmail(
  booking: NotifiableBooking,
  context: {
    hostEmail: string;
    listingTitle: string;
    sessionDateLabel?: string | null;
    sessionTimeLabel?: string | null;
  },
): EmailMessage {
  const subject = `Reminder: Transfer Slip waiting over 12 hours · ${context.listingTitle}`;
  const total = `฿${booking.total.toLocaleString('en-US')}`;
  const sessionBits = [context.sessionDateLabel, context.sessionTimeLabel]
    .filter(Boolean)
    .join(' at ');
  const lines = [
    `Reminder: A Transfer Slip from ${booking.guest_name} (${total}, ticket ${booking.ticket_code}) has been waiting over 12 hours.`,
    ...(sessionBits ? [`Session: ${sessionBits}`] : []),
    'Their seats stay held until you approve or reject the slip in Host Studio.',
  ];
  const text = lines.join('\n');
  const html = `<div>${lines.map((line) => `<p>${escapeHtml(line)}</p>`).join('')}</div>`;

  return {
    to: context.hostEmail,
    subject,
    text,
    html,
    tags: [{ name: 'event', value: 'slip_overdue' }],
  };
}

export function buildGuestCancelledHostEmail(
  booking: NotifiableBooking,
  context: {
    hostEmail: string;
    listingTitle: string;
    guestContact?: string | null;
    sessionDateLabel?: string | null;
    sessionTimeLabel?: string | null;
  },
): EmailMessage {
  const subject = `Guest cancelled · ${context.listingTitle}`;
  const total = `฿${booking.total.toLocaleString('en-US')}`;
  const seats = formatSeatsSummary(booking.adults, booking.youths);
  const sessionBits = [context.sessionDateLabel, context.sessionTimeLabel]
    .filter(Boolean)
    .join(' at ');
  const guestContact = (
    context.guestContact ??
    booking.guest_contact ??
    ''
  ).trim();

  const lines = [
    `${booking.guest_name} cancelled their booking (${seats}, ticket ${booking.ticket_code}) for ${context.listingTitle}.`,
    ...(sessionBits ? [`Session: ${sessionBits}`] : []),
    'Their seats have been released back to your Session.',
    ...(booking.total > 0
      ? [
          `Refund pending: ${total} via direct PromptPay transfer.`,
          ...(guestContact
            ? [`Guest contact for refund: ${guestContact}`]
            : ['Check Host Studio for the guest contact details.']),
          'Once transferred, click Mark Refunded in Host Studio to notify the guest.',
        ]
      : ['This was a free booking (฿0) — no refund transfer is needed.']),
  ];
  const text = lines.join('\n');
  const html = `<div>${lines.map((line) => `<p>${escapeHtml(line)}</p>`).join('')}</div>`;

  return {
    to: context.hostEmail,
    subject,
    text,
    html,
    tags: [{ name: 'event', value: 'guest_cancelled' }],
  };
}

export function buildSessionCancelledGuestEmail(
  booking: NotifiableBooking,
  context: {
    guestEmail: string;
    listingTitle: string;
    studioName?: string | null;
    sessionDateLabel?: string | null;
    sessionTimeLabel?: string | null;
    cancelReason?: string | null;
  },
): EmailMessage {
  const subject = `Session cancelled · ${context.listingTitle}`;
  const studioLabel = context.studioName?.trim() || 'The host';
  const total = `฿${booking.total.toLocaleString('en-US')}`;
  const sessionBits = [context.sessionDateLabel, context.sessionTimeLabel]
    .filter(Boolean)
    .join(' at ');
  const reason = (context.cancelReason ?? booking.cancel_reason ?? '').trim();

  const lines = [
    `${studioLabel} cancelled the session for ${context.listingTitle} (booking ${booking.ticket_code}).`,
    ...(sessionBits ? [`Session: ${sessionBits}`] : []),
    ...(reason ? [`Cancellation reason: ${reason}`] : []),
    ...(booking.total > 0
      ? [
          `Your booking (${total}) is marked Cancelled — Refund Pending. ${studioLabel} will transfer your PromptPay refund directly.`,
        ]
      : ['Your free booking (฿0) has been cancelled.']),
  ];
  const text = lines.join('\n');
  const html = `<div>${lines.map((line) => `<p>${escapeHtml(line)}</p>`).join('')}</div>`;

  return {
    to: context.guestEmail,
    subject,
    text,
    html,
    tags: [{ name: 'event', value: 'session_cancelled' }],
  };
}

export function buildBookingRefundedGuestEmail(
  booking: NotifiableBooking,
  context: {
    guestEmail: string;
    listingTitle: string;
    studioName?: string | null;
    sessionDateLabel?: string | null;
    sessionTimeLabel?: string | null;
  },
): EmailMessage {
  const subject = `Refund confirmed · ${context.listingTitle}`;
  const studioLabel = context.studioName?.trim() || 'The host';
  const total = `฿${booking.total.toLocaleString('en-US')}`;
  const sessionBits = [context.sessionDateLabel, context.sessionTimeLabel]
    .filter(Boolean)
    .join(' at ');

  const lines = [
    `${studioLabel} confirmed your PromptPay refund of ${total} for ${context.listingTitle} (booking ${booking.ticket_code}).`,
    ...(sessionBits ? [`Session: ${sessionBits}`] : []),
    'Please check your bank account to confirm the transfer arrived.',
  ];
  const text = lines.join('\n');
  const html = `<div>${lines.map((line) => `<p>${escapeHtml(line)}</p>`).join('')}</div>`;

  return {
    to: context.guestEmail,
    subject,
    text,
    html,
    tags: [{ name: 'event', value: 'booking_refunded' }],
  };
}

export function createTransportNotifier(
  transport: EmailTransport,
  resolveContext: (
    booking: NotifiableBooking,
  ) => Promise<BookingNotificationContext>,
): BookingNotifier {
  return async (event, booking) => {
    const context = await resolveContext(booking);
    switch (event) {
      case 'slip_uploaded': {
        if (!context.hostEmail) {
          throw new Error(
            'Host email unavailable for slip_uploaded notification',
          );
        }
        await transport.send(
          buildSlipUploadedHostEmail(booking, {
            hostEmail: context.hostEmail,
            listingTitle: context.listingTitle,
          }),
        );
        return;
      }
      case 'booking_approved': {
        if (!context.guestEmail) {
          throw new Error(
            'Guest email unavailable for booking_approved notification',
          );
        }
        await transport.send(
          buildBookingApprovedGuestEmail(booking, {
            guestEmail: context.guestEmail,
            listingTitle: context.listingTitle,
            studioName: context.studioName,
            sessionDateLabel: context.sessionDateLabel,
            sessionTimeLabel: context.sessionTimeLabel,
            meetingPoint: context.meetingPoint,
          }),
        );
        return;
      }
      case 'booking_rejected': {
        if (!context.guestEmail) {
          throw new Error(
            'Guest email unavailable for booking_rejected notification',
          );
        }
        await transport.send(
          buildBookingRejectedGuestEmail(booking, {
            guestEmail: context.guestEmail,
            listingTitle: context.listingTitle,
            listingSlug: context.listingSlug,
            studioName: context.studioName,
            rejectionReason:
              context.rejectionReason ?? booking.rejection_reason,
          }),
        );
        return;
      }
      case 'slip_overdue': {
        if (!context.hostEmail) {
          throw new Error(
            'Host email unavailable for slip_overdue notification',
          );
        }
        await transport.send(
          buildSlipOverdueHostEmail(booking, {
            hostEmail: context.hostEmail,
            listingTitle: context.listingTitle,
            sessionDateLabel: context.sessionDateLabel,
            sessionTimeLabel: context.sessionTimeLabel,
          }),
        );
        return;
      }
      case 'guest_cancelled': {
        if (!context.hostEmail) {
          throw new Error(
            'Host email unavailable for guest_cancelled notification',
          );
        }
        await transport.send(
          buildGuestCancelledHostEmail(booking, {
            hostEmail: context.hostEmail,
            listingTitle: context.listingTitle,
            guestContact: context.guestContact ?? booking.guest_contact,
            sessionDateLabel: context.sessionDateLabel,
            sessionTimeLabel: context.sessionTimeLabel,
          }),
        );
        return;
      }
      case 'session_cancelled': {
        if (!context.guestEmail) {
          throw new Error(
            'Guest email unavailable for session_cancelled notification',
          );
        }
        await transport.send(
          buildSessionCancelledGuestEmail(booking, {
            guestEmail: context.guestEmail,
            listingTitle: context.listingTitle,
            studioName: context.studioName,
            sessionDateLabel: context.sessionDateLabel,
            sessionTimeLabel: context.sessionTimeLabel,
            cancelReason: context.cancelReason ?? booking.cancel_reason,
          }),
        );
        return;
      }
      case 'booking_refunded': {
        if (!context.guestEmail) {
          throw new Error(
            'Guest email unavailable for booking_refunded notification',
          );
        }
        await transport.send(
          buildBookingRefundedGuestEmail(booking, {
            guestEmail: context.guestEmail,
            listingTitle: context.listingTitle,
            studioName: context.studioName,
            sessionDateLabel: context.sessionDateLabel,
            sessionTimeLabel: context.sessionTimeLabel,
          }),
        );
        return;
      }
      default:
        return;
    }
  };
}

export { createResendEmailTransport };
