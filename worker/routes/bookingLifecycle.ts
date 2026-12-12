import type { SupabaseClient } from '@supabase/supabase-js';
import type { Env, RouteContext } from '../types';
import { escapeHtml, jsonResponse } from '../http';
import { errorFields, log, resendErrorName } from '../log';

export type BookingLifecycleEvent =
  | 'slip_uploaded'
  | 'booking_approved'
  | 'booking_rejected'
  | 'guest_cancelled'
  | 'session_cancelled'
  | 'booking_refunded'
  | 'slip_overdue';

export interface NotifyPayload {
  event: BookingLifecycleEvent;
  bookingId: string;
}

// The stored booking status each event may announce
const REQUIRED_STATUS: Record<BookingLifecycleEvent, string[]> = {
  slip_uploaded: ['pending_verification'],
  slip_overdue: ['pending_verification'],
  booking_approved: ['confirmed'],
  booking_rejected: ['rejected'],
  // A free booking (total 0) is stored as 'cancelled', a paid one as 'cancelled_refund_pending'
  guest_cancelled: ['cancelled_refund_pending', 'cancelled'],
  session_cancelled: ['cancelled_refund_pending', 'cancelled'],
  booking_refunded: ['refunded'],
};

const EVENTS: BookingLifecycleEvent[] = [
  'slip_uploaded',
  'booking_approved',
  'booking_rejected',
  'guest_cancelled',
  'session_cancelled',
  'booking_refunded',
  'slip_overdue',
];

const GUEST_TRIGGERED: BookingLifecycleEvent[] = [
  'slip_uploaded',
  'guest_cancelled',
];
const HOST_TRIGGERED: BookingLifecycleEvent[] = [
  'booking_approved',
  'booking_rejected',
  'session_cancelled',
  'booking_refunded',
  'slip_overdue',
];

function formatThb(amount: number): string {
  return `฿${Number(amount).toLocaleString('en-US')}`;
}

function formatBangkok(iso: string): string {
  return new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Asia/Bangkok',
    weekday: 'short',
    day: 'numeric',
    month: 'short',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  }).format(new Date(iso));
}

export interface BookingRow {
  id: string;
  ticket_code: string;
  guest_user_id: string | null;
  guest_name: string;
  adults: number;
  youths: number;
  total: number;
  studio_id: string;
  listing_id: string;
  session_id: string;
  status: string;
  rejection_reason: string | null;
  overdue_reminder_sent_at: string | null;
}

interface BookingContext {
  booking: BookingRow;
  listingTitle: string;
  listingSlug: string | null;
  startsAt: string;
  sessionCancelReason: string | null;
  studioName: string;
  hostEmail: string | null;
  hostName: string;
  guestEmail: string | null;
}

interface BuiltEmail {
  to: string;
  subject: string;
  html: string;
  text: string;
}

function layout(
  heading: string,
  intro: string,
  rows: Array<[string, string]>,
  cta?: string,
): {
  html: string;
  text: string;
} {
  const rowHtml = rows
    .map(
      ([k, v]) =>
        `<tr><td style="padding:4px 12px 4px 0;color:#64748b">${escapeHtml(k)}</td><td style="padding:4px 0;font-weight:600">${escapeHtml(v)}</td></tr>`,
    )
    .join('');
  const html = `<div style="font-family:system-ui,-apple-system,sans-serif;max-width:480px;color:#0f172a">
  <h2 style="margin:0 0 8px">${escapeHtml(heading)}</h2>
  <p style="margin:0 0 12px">${escapeHtml(intro)}</p>
  <table style="font-size:14px;border-collapse:collapse">${rowHtml}</table>
  ${cta ? `<p style="margin-top:16px;font-size:14px">${escapeHtml(cta)}</p>` : ''}
  <p style="margin-top:20px;font-size:12px;color:#94a3b8">Goooodstuff Thailand</p>
</div>`;
  const text = [
    heading,
    '',
    intro,
    '',
    ...rows.map(([k, v]) => `${k}: ${v}`),
    ...(cta ? ['', cta] : []),
  ].join('\n');
  return { html, text };
}

function buildEmail(
  event: BookingLifecycleEvent,
  ctx: BookingContext,
): BuiltEmail | { error: string } {
  const b = ctx.booking;
  const rows: Array<[string, string]> = [
    ['Listing', ctx.listingTitle],
    ['Session', formatBangkok(ctx.startsAt)],
    ['Guest', b.guest_name],
    [
      'Seats',
      `${b.adults} adult${b.adults === 1 ? '' : 's'}${b.youths ? ` + ${b.youths} youth` : ''}`,
    ],
    ['Total', formatThb(b.total)],
    ['Ticket', b.ticket_code],
  ];

  const toHost = (
    subject: string,
    heading: string,
    intro: string,
    cta?: string,
  ) => {
    if (!ctx.hostEmail) return { error: 'Host email unavailable' };
    const { html, text } = layout(heading, intro, rows, cta);
    return { to: ctx.hostEmail, subject, html, text };
  };
  const toGuest = (
    subject: string,
    heading: string,
    intro: string,
    cta?: string,
  ) => {
    if (!ctx.guestEmail) return { error: 'Guest email unavailable' };
    const { html, text } = layout(heading, intro, rows, cta);
    return { to: ctx.guestEmail, subject, html, text };
  };

  switch (event) {
    case 'slip_uploaded':
      return toHost(
        `New Transfer Slip to review · ${ctx.listingTitle}`,
        'New Transfer Slip to review',
        `${b.guest_name} uploaded a PromptPay Transfer Slip for ${ctx.studioName}. Their seats are held until you review it.`,
        'Open Host Studio to check the slip against your bank statement, then approve or reject it.',
      );
    case 'slip_overdue':
      return toHost(
        `Reminder: Transfer Slip waiting over 12 hours · ${ctx.listingTitle}`,
        'Transfer Slip awaiting review',
        `A Transfer Slip from ${b.guest_name} has been waiting more than 12 hours. Their seats stay held until you approve or reject it.`,
        'Open Host Studio to review it.',
      );
    case 'guest_cancelled':
      return toHost(
        `Guest cancelled · ${ctx.listingTitle}`,
        'A Guest cancelled their booking',
        `${b.guest_name} cancelled their booking. The seats have been released.`,
      );
    case 'booking_approved':
      return toGuest(
        `Your booking is confirmed · ${ctx.listingTitle}`,
        'Your booking is confirmed',
        `${ctx.studioName} verified your Transfer Slip. Your e-ticket is now ready in the app.`,
      );
    case 'booking_rejected': {
      const resolvedReason = b.rejection_reason?.trim() || '';
      const bookAgainCta = ctx.listingSlug
        ? `Want to try again? Open /listings/${ctx.listingSlug}/book to submit a fresh booking.`
        : 'You can submit a new booking from the listing page.';
      return toGuest(
        `Transfer Slip rejected · ${ctx.listingTitle}`,
        'Your Transfer Slip was rejected',
        resolvedReason
          ? `${ctx.studioName} could not verify your payment: ${resolvedReason}. Your held seats have been released.`
          : `${ctx.studioName} could not verify your payment. Your held seats have been released.`,
        bookAgainCta,
      );
    }
    case 'session_cancelled': {
      const reason = ctx.sessionCancelReason?.trim() || '';
      return toGuest(
        `Session cancelled · ${ctx.listingTitle}`,
        'Your session was cancelled',
        reason
          ? `${ctx.studioName} cancelled this session (${reason}). If you paid, the host will arrange your refund.`
          : `${ctx.studioName} cancelled this session. If you paid, the host will arrange your refund.`,
      );
    }
    case 'booking_refunded':
      return toGuest(
        `Refund confirmed · ${ctx.listingTitle}`,
        'Your PromptPay refund has been marked sent',
        `${ctx.studioName} marked your refund of ${formatThb(b.total)} as transferred. Please check your bank account to confirm it arrived.`,
      );
  }
}

async function sendViaResend(
  email: BuiltEmail,
  event: BookingLifecycleEvent,
  env: Env,
  fetchImpl: typeof fetch,
): Promise<{ provider: 'resend' | 'dry-run'; id: string }> {
  const apiKey = env.RESEND_API_KEY;
  if (!apiKey) {
    log('info', 'notification dry run', { route: 'booking-lifecycle', event });
    return { provider: 'dry-run', id: `dry_run_${Date.now()}` };
  }

  const from = env.EMAIL_FROM ?? 'Goooodstuff <hello@goooodstuff.th>';
  const response = await fetchImpl('https://api.resend.com/emails', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${apiKey}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      from,
      to: [email.to],
      subject: email.subject,
      html: email.html,
      text: email.text,
      tags: [{ name: 'event', value: event }],
    }),
  });

  if (!response.ok) {
    log('error', 'resend error', {
      route: 'booking-lifecycle',
      event,
      status: response.status,
      resendError: await resendErrorName(response),
    });
    throw new Error(`Resend API error (${response.status})`);
  }
  const data = (await response.json()) as { id?: string };
  return { provider: 'resend', id: data.id ?? `resend_${Date.now()}` };
}

export function parseBookingLifecyclePayload(
  value: unknown,
): NotifyPayload | string {
  const payload = value as Partial<NotifyPayload> | null;
  if (
    !payload?.event ||
    !EVENTS.includes(payload.event as BookingLifecycleEvent)
  ) {
    return 'Unknown or missing event';
  }
  if (!payload.bookingId || typeof payload.bookingId !== 'string') {
    return 'bookingId is required';
  }
  return {
    event: payload.event as BookingLifecycleEvent,
    bookingId: payload.bookingId,
  };
}

export async function handleBookingLifecycle(
  payload: NotifyPayload,
  ctx: RouteContext,
) {
  // slip_overdue is a scheduled system job, never a user request
  if (payload.event === 'slip_overdue') {
    return jsonResponse(
      { error: 'Not allowed to send this notification' },
      403,
    );
  }

  const db = ctx.userClient;

  // RLS decides what the caller can see: a booking they cannot read looks the same as a missing one
  const { data: booking, error: bookingError } = await db
    .from('bookings')
    .select(
      'id, ticket_code, guest_user_id, guest_name, adults, youths, total, studio_id, listing_id, session_id, status, rejection_reason, overdue_reminder_sent_at',
    )
    .eq('id', payload.bookingId)
    .maybeSingle<BookingRow>();

  if (bookingError) {
    log('error', 'booking read failed', {
      route: 'booking-lifecycle',
      event: payload.event,
      code: bookingError.code,
      error: bookingError.message,
    });
    return jsonResponse({ error: 'Could not read the booking' }, 500);
  }
  if (!booking) {
    return jsonResponse(
      { error: 'Not allowed to send this notification' },
      403,
    );
  }

  const [
    { data: callerProfile },
    { data: studio },
    { data: listing },
    { data: session },
  ] = await Promise.all([
    db
      .from('profiles')
      .select('is_admin')
      .eq('id', ctx.userId)
      .maybeSingle<{ is_admin: boolean }>(),
    db
      .from('studios')
      .select('name, owner_id')
      .eq('id', booking.studio_id)
      .maybeSingle<{ name: string; owner_id: string }>(),
    db
      .from('listings')
      .select('title, slug')
      .eq('id', booking.listing_id)
      .maybeSingle<{ title: string; slug: string }>(),
    db
      .from('sessions')
      .select('starts_at, cancel_reason')
      .eq('id', booking.session_id)
      .maybeSingle<{ starts_at: string; cancel_reason: string | null }>(),
  ]);

  if (!studio) {
    return jsonResponse({ error: 'Studio not found' }, 404);
  }

  const isGuest = booking.guest_user_id === ctx.userId;
  const isOwner = studio.owner_id === ctx.userId;
  const callerIsAdmin = Boolean(callerProfile?.is_admin);
  const allowed = GUEST_TRIGGERED.includes(payload.event)
    ? isGuest
    : HOST_TRIGGERED.includes(payload.event)
      ? isOwner || callerIsAdmin
      : false;
  if (!allowed) {
    return jsonResponse(
      { error: 'Not allowed to send this notification' },
      403,
    );
  }

  if (!REQUIRED_STATUS[payload.event].includes(booking.status)) {
    return jsonResponse(
      { ok: false, error: 'Booking status does not match this event' },
      409,
    );
  }

  if (!ctx.createServiceClient) {
    return jsonResponse({ error: 'Function is not configured' }, 500);
  }
  // Guests cannot read the Host's profile under RLS, so recipient emails need the service role
  const result = await sendLifecycleEmail(
    payload.event,
    {
      booking,
      studio,
      listing,
      session,
    },
    ctx.createServiceClient(),
    ctx.env,
    ctx.fetch,
  );

  if (!result.ok) {
    return jsonResponse({ ok: false, error: result.error }, result.status);
  }
  return jsonResponse({
    ok: true,
    event: payload.event,
    provider: result.provider,
    id: result.id,
  });
}

export type LifecycleSendResult =
  | { ok: true; provider: 'resend' | 'dry-run'; id: string }
  | { ok: false; status: 422 | 502; error: string };

// Shared with the Slip Check queue job, which sends the same emails without a user request
export async function sendLifecycleEmail(
  event: BookingLifecycleEvent,
  rows: {
    booking: BookingRow;
    studio: { name: string; owner_id: string };
    listing: { title: string; slug: string } | null;
    session: { starts_at: string; cancel_reason: string | null } | null;
  },
  admin: SupabaseClient,
  env: Env,
  fetchImpl: typeof fetch,
): Promise<LifecycleSendResult> {
  const { booking, studio, listing, session } = rows;
  const [{ data: hostProfile }, { data: guestProfile }] = await Promise.all([
    admin
      .from('profiles')
      .select('email, display_name')
      .eq('id', studio.owner_id)
      .maybeSingle<{ email: string | null; display_name: string | null }>(),
    booking.guest_user_id
      ? admin
          .from('profiles')
          .select('email')
          .eq('id', booking.guest_user_id)
          .maybeSingle<{ email: string | null }>()
      : Promise.resolve({ data: null }),
  ]);

  const email = buildEmail(event, {
    booking,
    listingTitle: listing?.title ?? 'your listing',
    listingSlug: listing?.slug ?? null,
    startsAt: session?.starts_at ?? new Date().toISOString(),
    sessionCancelReason: session?.cancel_reason ?? null,
    studioName: studio.name,
    hostEmail: hostProfile?.email ?? null,
    hostName: hostProfile?.display_name ?? 'Host',
    guestEmail: guestProfile?.email ?? null,
  });

  if ('error' in email) {
    return { ok: false, status: 422, error: email.error };
  }

  try {
    const result = await sendViaResend(email, event, env, fetchImpl);
    return { ok: true, ...result };
  } catch (err) {
    log('error', 'notification send failed', {
      route: 'booking-lifecycle',
      event,
      ...errorFields(err),
    });
    return {
      ok: false,
      status: 502,
      error: err instanceof Error ? err.message : 'Send failed',
    };
  }
}
