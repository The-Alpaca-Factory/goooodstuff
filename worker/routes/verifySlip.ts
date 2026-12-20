import { apiError, jsonResponse } from '../http';
import { sendBookingPushes } from '../bookingPush';
import { reportError } from '../errorTracking';
import { errorFields, log } from '../log';
import type { SlipCheckMessage } from '../slipCheck';
import { isSlipCheckEnabled } from '../slipCheckFlag';
import type { RouteContext } from '../types';

const STUB_HEADER = 'X-Stub-Slip-Code';

interface BookingForCheck {
  id: string;
  status: string;
  payment_method: string;
  transfer_slip_path: string | null;
  slip_replaced_at: string | null;
}

// RLS on the caller's token proves they are the Guest. The service role is never used here (ADR 0008).
export async function handleVerifySlip(
  bookingId: string,
  stubCode: string | null,
  ctx: RouteContext,
) {
  if (
    !(await isSlipCheckEnabled(
      ctx.env,
      { waitUntil: ctx.waitUntil },
      ctx.userId,
    ))
  ) {
    return jsonResponse({ queued: false as const }, 202);
  }

  const { data: booking, error } = await ctx.userClient
    .from('bookings')
    .select('id, status, payment_method, transfer_slip_path, slip_replaced_at')
    .eq('id', bookingId)
    .eq('guest_user_id', ctx.userId)
    .maybeSingle<BookingForCheck>();
  if (error) {
    log('error', 'verify slip booking read failed', { code: error.code });
    return apiError('Could not read the booking', 500);
  }
  if (!booking) return apiError('Booking not found', 404);
  if (
    booking.status !== 'pending_verification' ||
    booking.payment_method !== 'promptpay' ||
    !booking.transfer_slip_path
  ) {
    return apiError('This booking has no slip to check', 409);
  }

  // One claim per slip: Slip2Go charges per check, and two requests must not queue two jobs
  const { data: jobId, error: claimError } = await ctx.userClient.rpc(
    'claim_slip_check',
    { p_booking_id: booking.id },
  );
  if (claimError) {
    log('error', 'verify slip claim failed', { code: claimError.code });
    return apiError('Could not request the check', 500);
  }
  if (typeof jobId !== 'string' || !jobId) {
    return jsonResponse({ queued: false as const }, 202);
  }

  const message: SlipCheckMessage = {
    bookingId: booking.id,
    jobId,
    ...(stubCode ? { stubCode } : {}),
  };
  try {
    await ctx.env.SLIP_CHECK_QUEUE.send(message);
  } catch (error) {
    // The claim stays: a guest-callable release would let a fake slip loop paid Slip2Go calls. A retry claims again after 30 minutes.
    reportError(ctx.env, undefined, error);
    log('error', 'verify slip enqueue failed', errorFields(error));
    await pushHostToReview(booking.id, ctx);
    return apiError('Could not queue the check', 503);
  }
  return jsonResponse({ queued: true as const }, 202);
}

export function readStubCode(req: Request): string | null {
  return req.headers.get(STUB_HEADER);
}

// No check will run, so the Host hears about the pending slip now. Reads run as the Guest under RLS, like the lifecycle route.
async function pushHostToReview(bookingId: string, ctx: RouteContext) {
  try {
    const db = ctx.userClient;
    const { data: row } = await db
      .from('bookings')
      .select('id, guest_user_id, studio_id, listing_id, session_id')
      .eq('id', bookingId)
      .maybeSingle<{
        id: string;
        guest_user_id: string | null;
        studio_id: string;
        listing_id: string;
        session_id: string;
      }>();
    if (!row) return;
    const [{ data: studio }, { data: listing }, { data: session }] =
      await Promise.all([
        db
          .from('studios')
          .select('owner_id')
          .eq('id', row.studio_id)
          .maybeSingle<{ owner_id: string }>(),
        db
          .from('listings')
          .select('title, slug')
          .eq('id', row.listing_id)
          .maybeSingle<{ title: string; slug: string }>(),
        db
          .from('sessions')
          .select('starts_at')
          .eq('id', row.session_id)
          .maybeSingle<{ starts_at: string }>(),
      ]);
    if (!studio) return;
    sendBookingPushes(ctx, 'slip_uploaded', {
      booking: row,
      studio,
      listing,
      session,
    });
  } catch (error) {
    log('warn', 'verify slip push failed', errorFields(error));
  }
}
