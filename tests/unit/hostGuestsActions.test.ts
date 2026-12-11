import { describe, expect, it, vi } from 'vitest';
import type { SupabaseClient } from '@supabase/supabase-js';
import {
  applyHostBookingUpdate,
  approveHostBooking,
  rejectHostBooking,
  type HostGuestBooking,
} from '../../src/services/hostGuestsService';
import type { DbBookingRow } from '../../src/services/bookingsService';

function makeRow(overrides: Partial<DbBookingRow> = {}): DbBookingRow {
  return {
    id: 'b1',
    ticket_code: 'T-1',
    session_id: 's1',
    listing_id: 'l1',
    studio_id: 'st1',
    guest_user_id: 'g1',
    guest_name: 'Nok',
    guest_contact: '0812345678',
    guest_note: null,
    adults: 2,
    youths: 0,
    seat_count: 2,
    unit_price_snapshot: 500,
    youth_price_snapshot: 0,
    subtotal: 1000,
    total: 1000,
    cancellation_policy_snapshot: 'flexible',
    payment_method: 'promptpay',
    transfer_slip_path: 'slip.png',
    rejection_reason: null,
    is_walk_in: false,
    status: 'confirmed',
    checked_in_at: null,
    cancelled_at: null,
    refunded_at: null,
    created_at: '2026-01-01T00:00:00Z',
    updated_at: '2026-01-01T00:00:00Z',
    ...overrides,
  } as DbBookingRow;
}

function makeClient(row: DbBookingRow) {
  const rpc = vi.fn().mockResolvedValue({ data: row, error: null });
  return { client: { rpc } as unknown as SupabaseClient, rpc };
}

describe('host approve and reject do not wait for the notifier', () => {
  it('resolves approve before the notifier settles', async () => {
    const { client } = makeClient(makeRow());
    let release: () => void = () => {};
    const notifier = vi.fn(
      () => new Promise<void>((resolve) => (release = resolve)),
    );

    const res = await approveHostBooking('b1', { client, notifier });

    expect(res.booking?.status).toBe('confirmed');
    expect(notifier).toHaveBeenCalledTimes(1);
    let settled = false;
    void res.notification?.then(() => (settled = true));
    await Promise.resolve();
    expect(settled).toBe(false);

    release();
    await expect(res.notification).resolves.toEqual({
      dispatched: true,
      error: null,
    });
  });

  it('logs a failed notification without rejecting', async () => {
    const { client } = makeClient(
      makeRow({ status: 'rejected', rejection_reason: 'blurry' }),
    );
    const spy = vi.spyOn(console, 'error').mockImplementation(() => {});
    const notifier = vi.fn().mockRejectedValue(new Error('smtp down'));

    const res = await rejectHostBooking('b1', 'blurry', { client, notifier });

    expect(res.error).toBeNull();
    await expect(res.notification).resolves.toEqual({
      dispatched: false,
      error: 'smtp down',
    });
    expect(spy).toHaveBeenCalled();
    spy.mockRestore();
  });
});

describe('applyHostBookingUpdate', () => {
  const existing = {
    id: 'b1',
    status: 'pending',
    dbStatus: 'pending_verification',
    checkedIn: false,
    rejectionReason: null,
    seatCount: 2,
    sessionBookedSeats: 5,
    createdAt: new Date().toISOString(),
  } as unknown as HostGuestBooking;

  it('applies the approved status from the RPC row', () => {
    const next = applyHostBookingUpdate(existing, makeRow());
    expect(next.dbStatus).toBe('confirmed');
    expect(next.isOverdueSlip).toBe(false);
    expect(next.sessionBookedSeats).toBe(5);
  });

  it('releases seats and stores the reason on reject', () => {
    const next = applyHostBookingUpdate(
      existing,
      makeRow({ status: 'rejected', rejection_reason: 'blurry' }),
    );
    expect(next.dbStatus).toBe('rejected');
    expect(next.rejectionReason).toBe('blurry');
    expect(next.sessionBookedSeats).toBe(3);
  });
});
