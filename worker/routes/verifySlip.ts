import { jsonResponse } from '../http';
import { log } from '../log';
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

  // A slip is checked once: Slip2Go charges per check. A replacement slip is a new check.
  const { data: latest } = await ctx.userClient
    .from('payment_verifications')
    .select('created_at')
    .eq('booking_id', booking.id)
    .order('created_at', { ascending: false })
    .limit(1)
    .maybeSingle<{ created_at: string }>();
  if (
    latest &&
    (!booking.slip_replaced_at || latest.created_at > booking.slip_replaced_at)
  ) {
    return jsonResponse({ queued: false as const, checked: true }, 200);
  }

  const message: SlipCheckMessage = {
    bookingId: booking.id,
    ...(stubCode ? { stubCode } : {}),
  };
  await ctx.env.SLIP_CHECK_QUEUE.send(message);
  return jsonResponse({ queued: true as const }, 202);
}

export function readStubCode(req: Request): string | null {
  return req.headers.get(STUB_HEADER);
}
