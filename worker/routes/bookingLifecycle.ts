import type { SupabaseClient } from '@supabase/supabase-js';
import type { Env, RouteContext } from '../types';
import { apiError, escapeHtml, forbidden, jsonResponse } from '../http';
import { senderFrom, sendEmail } from '../email';
import { formatBangkok, sendBookingPushes } from '../bookingPush';
import { isSlipCheckEnabled } from '../slipCheckFlag';
import { errorFields, log } from '../log';
import { canTrigger, loadCallerIsAdmin } from '../triggerAuth';

export const BOOKING_LIFECYCLE_EVENTS = [
  'slip_uploaded',
  'booking_approved',
  'booking_rejected',
  'guest_cancelled',
  'session_cancelled',
  'booking_refunded',
  'slip_overdue',
  // A confirmed Free Listing Booking: a push to the Host, no email
  'free_booking_confirmed',
] as const;

const FREE_CONFIRM_WINDOW_MS = 10 * 60 * 1000;

export type BookingLifecycleEvent = (typeof BOOKING_LIFECYCLE_EVENTS)[number];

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
  free_booking_confirmed: ['confirmed'],
};

function formatThb(amount: number): string {
  return `฿${Number(amount).toLocaleString('en-US')}`;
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

type EmailEvent = Exclude<BookingLifecycleEvent, 'free_booking_confirmed'>;

function buildEmail(
  event: EmailEvent,
  ctx: BookingContext,
): BuiltEmail | { noEmailFor: 'host' | 'guest' } {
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

  const toRecipient = (
    recipient: 'host' | 'guest',
    content: { subject: string; heading: string; intro: string; cta?: string },
  ) => {
    const to = recipient === 'host' ? ctx.hostEmail : ctx.guestEmail;
    if (!to) {
      return { noEmailFor: recipient };
    }
    const { subject, heading, intro, cta } = content;
    const { html, text } = layout(heading, intro, rows, cta);
    return { to, subject, html, text };
  };

  switch (event) {
    case 'slip_uploaded':
      return toRecipient('host', {
        subject: `New Transfer Slip to review · ${ctx.listingTitle}`,
        heading: 'New Transfer Slip to review',
        intro: `${b.guest_name} uploaded a PromptPay Transfer Slip for ${ctx.studioName}. Their seats are held until you review it.`,
        cta: 'Open Host Studio to check the slip against your bank statement, then approve or reject it.',
      });
    case 'slip_overdue':
      return toRecipient('host', {
        subject: `Reminder: Transfer Slip waiting over 12 hours · ${ctx.listingTitle}`,
        heading: 'Transfer Slip awaiting review',
        intro: `A Transfer Slip from ${b.guest_name} has been waiting more than 12 hours. Their seats stay held until you approve or reject it.`,
        cta: 'Open Host Studio to review it.',
      });
    case 'guest_cancelled':
      return toRecipient('host', {
        subject: `Guest cancelled · ${ctx.listingTitle}`,
        heading: 'A Guest cancelled their booking',
        intro: `${b.guest_name} cancelled their booking. The seats have been released.`,
      });
    case 'booking_approved':
      return toRecipient('guest', {
        subject: `Your booking is confirmed · ${ctx.listingTitle}`,
        heading: 'Your booking is confirmed',
        intro: `${ctx.studioName} verified your Transfer Slip. Your e-ticket is now ready in the app.`,
      });
    case 'booking_rejected': {
      const resolvedReason = b.rejection_reason?.trim() || '';
      const bookAgainCta = ctx.listingSlug
        ? `Want to try again? Open /listings/${ctx.listingSlug}/book to submit a fresh booking.`
        : 'You can submit a new booking from the listing page.';
      return toRecipient('guest', {
        subject: `Transfer Slip rejected · ${ctx.listingTitle}`,
        heading: 'Your Transfer Slip was rejected',
        intro: resolvedReason
          ? `${ctx.studioName} could not verify your payment: ${resolvedReason}. Your held seats have been released.`
          : `${ctx.studioName} could not verify your payment. Your held seats have been released.`,
        cta: bookAgainCta,
      });
    }
    case 'session_cancelled': {
      const reason = ctx.sessionCancelReason?.trim() || '';
      return toRecipient('guest', {
        subject: `Session cancelled · ${ctx.listingTitle}`,
        heading: 'Your session was cancelled',
        intro: reason
          ? `${ctx.studioName} cancelled this session (${reason}). If you paid, the host will arrange your refund.`
          : `${ctx.studioName} cancelled this session. If you paid, the host will arrange your refund.`,
      });
    }
    case 'booking_refunded':
      return toRecipient('guest', {
        subject: `Refund confirmed · ${ctx.listingTitle}`,
        heading: 'Your PromptPay refund has been marked sent',
        intro: `${ctx.studioName} marked your refund of ${formatThb(b.total)} as transferred. Please check your bank account to confirm it arrived.`,
      });
  }
}

async function sendViaResend(
  email: BuiltEmail,
  event: EmailEvent,
  env: Env,
  fetchImpl: typeof fetch,
): Promise<{ provider: 'resend' | 'dry-run'; id: string }> {
  const result = await sendEmail({
    apiKey: env.RESEND_API_KEY,
    from: senderFrom(env),
    email,
    tags: [{ name: 'event', value: event }],
    route: 'booking-lifecycle',
    event,
    fetch: fetchImpl,
  });
  if (result.kind === 'dry-run') {
    return { provider: 'dry-run', id: `dry_run_${Date.now()}` };
  }
  if (result.kind === 'error') {
    throw new Error(`Resend API error (${result.status})`);
  }
  const data = await result.readBody();
  return { provider: 'resend', id: data.id ?? `resend_${Date.now()}` };
}

export function parseBookingLifecyclePayload(
  value: unknown,
): NotifyPayload | string {
  const payload = value as Partial<NotifyPayload> | null;
  if (
    !payload?.event ||
    !(BOOKING_LIFECYCLE_EVENTS as readonly string[]).includes(payload.event)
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
    return forbidden();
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
    return apiError('Could not read the booking', 500);
  }
  if (!booking) {
    return forbidden();
  }

  const [
    callerIsAdmin,
    { data: studio },
    { data: listing },
    { data: session },
  ] = await Promise.all([
    loadCallerIsAdmin(db, ctx.userId),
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
    return apiError('Studio not found', 404);
  }

  const allowed = canTrigger(payload.event, {
    isGuest: booking.guest_user_id === ctx.userId,
    isOwner: studio.owner_id === ctx.userId,
    isAdmin: callerIsAdmin,
  });
  if (!allowed) {
    return forbidden();
  }

  if (!REQUIRED_STATUS[payload.event].includes(booking.status)) {
    return apiError('Booking status does not match this event', 409);
  }
  if (payload.event === 'free_booking_confirmed') {
    if (booking.total !== 0) return apiError('Booking is not free', 409);
    // Only just after the Booking is made, so a Guest cannot send the Host push again later
    const { data: created } = await db
      .from('bookings')
      .select('created_at')
      .eq('id', booking.id)
      .maybeSingle<{ created_at: string }>();
    const age = created
      ? Date.now() - new Date(created.created_at).getTime()
      : NaN;
    if (!(age <= FREE_CONFIRM_WINDOW_MS)) {
      return apiError('Booking is too old for this event', 409);
    }
  }

  if (!ctx.createServiceClient) {
    return apiError('Function is not configured', 500);
  }
  // Guests cannot read the Host's profile under RLS, so recipient emails need the service role
  const rows = { booking, studio, listing, session };

  // The push goes out first and never waits, so an email failure cannot stop it
  // With Slip Check on, the job tells the Host once the check leaves the Booking pending
  if (
    payload.event !== 'slip_uploaded' ||
    !(await isSlipCheckEnabled(
      ctx.env,
      { waitUntil: ctx.waitUntil },
      ctx.userId,
    ))
  ) {
    sendBookingPushes(
      {
        env: ctx.env,
        fetch: ctx.fetch,
        createServiceClient: ctx.createServiceClient,
        waitUntil: ctx.waitUntil,
      },
      payload.event,
      rows,
    );
  }

  if (payload.event === 'free_booking_confirmed') {
    return jsonResponse({
      ok: true,
      event: payload.event,
      provider: 'none' as const,
      id: null,
    });
  }

  const result = await sendLifecycleEmail(
    payload.event,
    rows,
    ctx.createServiceClient(),
    ctx.env,
    ctx.fetch,
  );

  if (!result.ok) {
    return apiError(result.error, result.status);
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
  | { ok: true; provider: 'skipped'; id: null }
  | { ok: false; status: 500 | 502; error: string };

// Shared with the Slip Check queue job, which sends the same emails without a user request
export async function sendLifecycleEmail(
  event: EmailEvent,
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
  const [hostRead, guestRead] = await Promise.all([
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
      : Promise.resolve({ data: null, error: null }),
  ]);
  const hostProfile = hostRead.data;
  const guestProfile = guestRead.data;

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

  if ('noEmailFor' in email) {
    // A failed read is not a User without an email
    const readError = (email.noEmailFor === 'host' ? hostRead : guestRead)
      .error;
    if (readError) {
      log('error', 'recipient read failed', {
        route: 'booking-lifecycle',
        event,
        code: readError.code,
      });
      return { ok: false, status: 500, error: 'Could not read the recipient' };
    }
    log('info', 'notification skipped', {
      route: 'booking-lifecycle',
      event,
      reason: 'no_recipient_email',
    });
    return { ok: true, provider: 'skipped', id: null };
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
