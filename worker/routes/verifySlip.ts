import { jsonResponse } from '../http';
import { reportError } from '../errorTracking';
import { errorFields, log } from '../log';
import { isSlipCheckEnabled, type SlipCheckMessage } from '../slipCheck';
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
  if (!isSlipCheckEnabled(ctx.env)) {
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
    return jsonResponse({ error: 'Could not read the booking' }, 500);
  }
  if (!booking) return jsonResponse({ error: 'Booking not found' }, 404);
  if (
    booking.status !== 'pending_verification' ||
    booking.payment_method !== 'promptpay' ||
    !booking.transfer_slip_path
  ) {
    return jsonResponse({ error: 'This booking has no slip to check' }, 409);
  }

  // One claim per slip: Slip2Go charges per check, and two requests must not queue two jobs
  const { data: claimed, error: claimError } = await ctx.userClient.rpc(
    'claim_slip_check',
    { p_booking_id: booking.id },
  );
  if (claimError) {
    log('error', 'verify slip claim failed', { code: claimError.code });
    return jsonResponse({ error: 'Could not request the check' }, 500);
  }
  if (claimed !== true) {
    return jsonResponse({ queued: false as const, checked: true }, 202);
  }

  const message: SlipCheckMessage = {
    bookingId: booking.id,
    ...(stubCode ? { stubCode } : {}),
  };
  try {
    await ctx.env.SLIP_CHECK_QUEUE.send(message);
  } catch (error) {
    // Release the claim so the Guest's retry can queue the check again
    await ctx.userClient.rpc('release_slip_check_claim', {
      p_booking_id: booking.id,
    });
    reportError(ctx.env, undefined, error);
    log('error', 'verify slip enqueue failed', errorFields(error));
    return jsonResponse({ error: 'Could not queue the check' }, 503);
  }
  return jsonResponse({ queued: true as const }, 202);
}

export function readStubCode(req: Request): string | null {
  return req.headers.get(STUB_HEADER);
}
