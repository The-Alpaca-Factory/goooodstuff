// T6 (#44): Booking lifecycle transactional notifications (Resend REST API)
//
// POST { event, bookingId }
//   event: 'slip_uploaded' | 'booking_approved' | 'booking_rejected' | 'guest_cancelled'
//        | 'session_cancelled' | 'slip_overdue'
//
// Authorization (the caller's JWT is evaluated through RLS, so a caller can only
// notify about Bookings they can already see):
//   - slip_uploaded, guest_cancelled         → caller must be the booking Guest
//   - booking_approved, booking_rejected,
//     session_cancelled                      → caller must be the Studio owner or an Admin
//   - slip_overdue                           → service-role (scheduled reminder) only
//
// Falls back to dry-run (logs, sends nothing) when RESEND_API_KEY is unset.
// Only `slip_uploaded` is wired from the UI in T6; the other events are ready for T7/T8.

// deno-lint-ignore-file no-explicit-any
import { createClient } from 'npm:@supabase/supabase-js@2';

type BookingLifecycleEvent =
  | 'slip_uploaded'
  | 'booking_approved'
  | 'booking_rejected'
  | 'guest_cancelled'
  | 'session_cancelled'
  | 'booking_refunded'
  | 'slip_overdue';

interface NotifyPayload {
  event: BookingLifecycleEvent;
  bookingId: string;
  rejectionReason?: string | null;
  cancelReason?: string | null;
}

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

const CORS_HEADERS: Record<string, string> = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers':
    'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...CORS_HEADERS, 'Content-Type': 'application/json' },
  });
}

function escapeHtml(value: string): string {
  return value
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;');
}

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

interface BookingContext {
  booking: any;
  listingTitle: string;
  listingSlug: string | null;
  startsAt: string;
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
  rejectionReason?: string | null,
  cancelReason?: string | null,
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
      const resolvedReason =
        rejectionReason?.trim() || b.rejection_reason?.trim() || '';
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
      const reason = cancelReason?.trim() || b.cancel_reason?.trim() || '';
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
): Promise<{ provider: 'resend' | 'dry-run'; id: string }> {
  const apiKey = Deno.env.get('RESEND_API_KEY');
  if (!apiKey) {
    console.log(
      `[notify-booking-lifecycle] DRY RUN (${event}) → ${email.to}: ${email.subject}`,
    );
    return { provider: 'dry-run', id: `dry_run_${Date.now()}` };
  }

  const from =
    Deno.env.get('EMAIL_FROM') ?? 'Goooodstuff <hello@goooodstuff.th>';
  const response = await fetch('https://api.resend.com/emails', {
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
    const body = await response.text().catch(() => '');
    throw new Error(`Resend API error (${response.status}): ${body}`);
  }
  const data = (await response.json()) as { id?: string };
  return { provider: 'resend', id: data.id ?? `resend_${Date.now()}` };
}

Deno.serve(async (req: Request) => {
  if (req.method === 'OPTIONS') {
    return new Response('ok', { headers: CORS_HEADERS });
  }
  if (req.method !== 'POST') {
    return jsonResponse({ error: 'Method not allowed' }, 405);
  }

  let payload: NotifyPayload;
  try {
    payload = (await req.json()) as NotifyPayload;
  } catch {
    return jsonResponse({ error: 'Invalid JSON body' }, 400);
  }

  if (!payload?.event || !EVENTS.includes(payload.event)) {
    return jsonResponse({ error: 'Unknown or missing event' }, 400);
  }
  if (!payload.bookingId || typeof payload.bookingId !== 'string') {
    return jsonResponse({ error: 'bookingId is required' }, 400);
  }

  const supabaseUrl = Deno.env.get('SUPABASE_URL');
  const anonKey = Deno.env.get('SUPABASE_ANON_KEY');
  const serviceKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY');
  const authHeader = req.headers.get('Authorization') ?? '';
  if (!supabaseUrl || !anonKey || !serviceKey) {
    return jsonResponse({ error: 'Function is not configured' }, 500);
  }

  const admin = createClient(supabaseUrl, serviceKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });

  const isServiceRole = authHeader === `Bearer ${serviceKey}`;
  let callerId: string | null = null;
  let callerIsAdmin = false;

  if (!isServiceRole) {
    const userClient = createClient(supabaseUrl, anonKey, {
      global: { headers: { Authorization: authHeader } },
      auth: { persistSession: false, autoRefreshToken: false },
    });
    const { data: userData, error: userError } =
      await userClient.auth.getUser();
    if (userError || !userData.user) {
      return jsonResponse({ error: 'Authentication required' }, 401);
    }
    callerId = userData.user.id;
    const { data: callerProfile } = await admin
      .from('profiles')
      .select('is_admin')
      .eq('id', callerId)
      .maybeSingle();
    callerIsAdmin = Boolean(callerProfile?.is_admin);
  }

  const { data: booking, error: bookingError } = await admin
    .from('bookings')
    .select(
      'id, ticket_code, guest_user_id, guest_name, adults, youths, total, studio_id, listing_id, session_id, status, rejection_reason, overdue_reminder_sent_at',
    )
    .eq('id', payload.bookingId)
    .maybeSingle();

  if (bookingError || !booking) {
    return jsonResponse({ error: 'Booking not found' }, 404);
  }

  const [{ data: studio }, { data: listing }, { data: session }] =
    await Promise.all([
      admin
        .from('studios')
        .select('name, owner_id')
        .eq('id', booking.studio_id)
        .maybeSingle(),
      admin
        .from('listings')
        .select('title, slug')
        .eq('id', booking.listing_id)
        .maybeSingle(),
      admin
        .from('sessions')
        .select('starts_at')
        .eq('id', booking.session_id)
        .maybeSingle(),
    ]);

  if (!studio) {
    return jsonResponse({ error: 'Studio not found' }, 404);
  }

  // Event-level authorization
  if (!isServiceRole) {
    const isGuest = callerId !== null && booking.guest_user_id === callerId;
    const isOwner = callerId !== null && studio.owner_id === callerId;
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
  }

  // Guard against replaying slip_uploaded / slip_overdue for bookings no longer awaiting review
  if (
    (payload.event === 'slip_uploaded' || payload.event === 'slip_overdue') &&
    booking.status !== 'pending_verification'
  ) {
    return jsonResponse({
      ok: true,
      skipped: 'booking is not pending verification',
    });
  }

  // Prevent duplicate overdue reminder spam
  if (payload.event === 'slip_overdue' && booking.overdue_reminder_sent_at) {
    return jsonResponse({ ok: true, skipped: 'overdue reminder already sent' });
  }

  const [{ data: hostProfile }, { data: guestProfile }] = await Promise.all([
    admin
      .from('profiles')
      .select('email, display_name')
      .eq('id', studio.owner_id)
      .maybeSingle(),
    booking.guest_user_id
      ? admin
          .from('profiles')
          .select('email')
          .eq('id', booking.guest_user_id)
          .maybeSingle()
      : Promise.resolve({ data: null }),
  ]);

  const email = buildEmail(
    payload.event,
    {
      booking,
      listingTitle: listing?.title ?? 'your listing',
      listingSlug: listing?.slug ?? null,
      startsAt: session?.starts_at ?? new Date().toISOString(),
      studioName: studio.name,
      hostEmail: hostProfile?.email ?? null,
      hostName: hostProfile?.display_name ?? 'Host',
      guestEmail: guestProfile?.email ?? null,
    },
    payload.rejectionReason,
    payload.cancelReason,
  );

  if ('error' in email) {
    return jsonResponse({ ok: false, error: email.error }, 422);
  }

  try {
    const result = await sendViaResend(email, payload.event);
    if (payload.event === 'slip_overdue') {
      await admin
        .from('bookings')
        .update({ overdue_reminder_sent_at: new Date().toISOString() })
        .eq('id', booking.id);
    }
    return jsonResponse({ ok: true, event: payload.event, ...result });
  } catch (err) {
    console.error('[notify-booking-lifecycle] send failed', err);
    return jsonResponse(
      { ok: false, error: err instanceof Error ? err.message : 'Send failed' },
      502,
    );
  }
});
