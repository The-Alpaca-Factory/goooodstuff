import { describe, expect, it, vi } from 'vitest';
import type { SupabaseClient } from '@supabase/supabase-js';
import {
  guestCancelBooking,
  hostCancelSession,
  hostMarkBookingRefunded,
} from '../../src/services/cancellationService';
import {
  approveHostBooking,
  rejectHostBooking,
  sendOverdueSlipReminder,
} from '../../src/services/hostGuestsService';
import { createPaidBooking } from '../../src/services/bookingsService';
import type { DbBookingRow } from '../../src/services/bookingsService';

function row(overrides: Partial<DbBookingRow> = {}): DbBookingRow {
  return {
    id: 'b1',
    ticket_code: 'T-1',
    guest_user_id: 'g1',
    guest_name: 'Nok',
    guest_contact: '0812345678',
    adults: 2,
    youths: 1,
    total: 1000,
    rejection_reason: null,
    status: 'confirmed',
    ...overrides,
  } as DbBookingRow;
}

function clientWith(data: unknown) {
  const rpc = vi.fn().mockResolvedValue({ data, error: null });
  return { client: { rpc } as unknown as SupabaseClient, rpc };
}

describe('guestCancelBooking notification', () => {
  it('sends guest_cancelled with the guest contact', async () => {
    const { client } = clientWith(row());
    const notifier = vi.fn().mockResolvedValue(undefined);
    const res = await guestCancelBooking('b1', { client, notifier });
    expect(notifier).toHaveBeenCalledWith('guest_cancelled', {
      id: 'b1',
      ticket_code: 'T-1',
      guest_name: 'Nok',
      guest_contact: '0812345678',
      adults: 2,
      youths: 1,
      total: 1000,
    });
    expect(res).toMatchObject({
      error: null,
      notificationDispatched: true,
      notificationError: null,
    });
  });

  it('reports the error message of a failed notifier', async () => {
    const { client } = clientWith(row());
    const notifier = vi.fn().mockRejectedValue(new Error('smtp down'));
    const res = await guestCancelBooking('b1', { client, notifier });
    expect(res.notificationDispatched).toBe(false);
    expect(res.notificationError).toBe('smtp down');
  });

  it('uses the fixed text when the failure is not an Error', async () => {
    const { client } = clientWith(row());
    const notifier = vi.fn().mockRejectedValue('nope');
    const res = await guestCancelBooking('b1', { client, notifier });
    expect(res.notificationError).toBe('Host cancellation email failed');
  });

  it('sends nothing when the notifier is null', async () => {
    const { client } = clientWith(row());
    const res = await guestCancelBooking('b1', { client, notifier: null });
    expect(res).toMatchObject({
      error: null,
      notificationDispatched: false,
      notificationError: null,
    });
  });

  it('returns the unconfigured error without a client', async () => {
    const res = await guestCancelBooking('b1', { client: null });
    expect(res.error).toBe('Supabase is not configured.');
  });
});

describe('hostMarkBookingRefunded notification', () => {
  it('sends booking_refunded', async () => {
    const { client } = clientWith(row({ status: 'refunded' }));
    const notifier = vi.fn().mockResolvedValue(undefined);
    const res = await hostMarkBookingRefunded('b1', { client, notifier });
    expect(notifier).toHaveBeenCalledWith('booking_refunded', {
      id: 'b1',
      ticket_code: 'T-1',
      guest_name: 'Nok',
      guest_contact: '0812345678',
      adults: 2,
      youths: 1,
      total: 1000,
    });
    expect(res.notificationDispatched).toBe(true);
  });

  it('uses the fixed text when the failure is not an Error', async () => {
    const { client } = clientWith(row());
    const notifier = vi.fn().mockRejectedValue('nope');
    const res = await hostMarkBookingRefunded('b1', { client, notifier });
    expect(res.notificationError).toBe(
      'Guest refund confirmation email failed',
    );
  });

  it('skips a walk-in without an email address', async () => {
    const { client } = clientWith(
      row({ guest_user_id: null, guest_contact: '0812345678' }),
    );
    const notifier = vi.fn();
    const res = await hostMarkBookingRefunded('b1', { client, notifier });
    expect(notifier).not.toHaveBeenCalled();
    expect(res.notificationDispatched).toBe(false);
  });
});

describe('hostCancelSession notification', () => {
  it('sends session_cancelled per booking, skips walk-ins, collects errors', async () => {
    const { client } = clientWith([
      row({ id: 'b1', ticket_code: 'T-1' }),
      row({ id: 'b2', ticket_code: 'T-2', guest_user_id: null }),
      row({ id: 'b3', ticket_code: 'T-3' }),
      row({ id: 'b4', ticket_code: 'T-4' }),
    ]);
    const notifier = vi
      .fn()
      .mockResolvedValueOnce(undefined)
      .mockRejectedValueOnce(new Error('bounced'))
      .mockRejectedValueOnce('nope');
    const res = await hostCancelSession('s1', '  Rain  ', {
      client,
      notifier,
    });
    expect(notifier).toHaveBeenCalledTimes(3);
    expect(notifier).toHaveBeenNthCalledWith(
      1,
      'session_cancelled',
      expect.objectContaining({ id: 'b1', cancel_reason: 'Rain' }),
    );
    expect(res.notificationsDispatched).toBe(1);
    expect(res.notificationErrors).toEqual([
      'bounced',
      'Failed to email guest for booking T-4',
    ]);
  });

  it('rejects an empty reason before calling the database', async () => {
    const { client, rpc } = clientWith([]);
    const res = await hostCancelSession('s1', '  ', { client });
    expect(res.error).toBe(
      'Please enter a cancellation reason before cancelling this session.',
    );
    expect(rpc).not.toHaveBeenCalled();
  });
});

describe('host approve and reject notification', () => {
  it('sends booking_approved and booking_rejected', async () => {
    const { client } = clientWith(row({ rejection_reason: 'blurry' }));
    const notifier = vi.fn().mockResolvedValue(undefined);
    await approveHostBooking('b1', { client, notifier });
    await rejectHostBooking('b1', ' blurry ', { client, notifier });
    expect(notifier).toHaveBeenNthCalledWith(1, 'booking_approved', {
      id: 'b1',
      ticket_code: 'T-1',
      guest_name: 'Nok',
      adults: 2,
      youths: 1,
      total: 1000,
    });
    expect(notifier).toHaveBeenNthCalledWith(2, 'booking_rejected', {
      id: 'b1',
      ticket_code: 'T-1',
      guest_name: 'Nok',
      adults: 2,
      youths: 1,
      total: 1000,
      rejection_reason: 'blurry',
    });
  });

  it('uses the fixed texts when the failure is not an Error', async () => {
    const { client } = clientWith(row());
    const spy = vi.spyOn(console, 'error').mockImplementation(() => {});
    const notifier = vi.fn().mockRejectedValue('nope');
    const approved = await approveHostBooking('b1', { client, notifier });
    const rejected = await rejectHostBooking('b1', 'x', { client, notifier });
    await expect(approved.notification).resolves.toEqual({
      dispatched: false,
      error: 'Guest approval email failed',
    });
    await expect(rejected.notification).resolves.toEqual({
      dispatched: false,
      error: 'Guest rejection email failed',
    });
    spy.mockRestore();
  });
});

describe('sendOverdueSlipReminder notification', () => {
  const target = {
    id: 'b1',
    dbStatus: 'pending_verification',
    ticketCode: 'T-1',
    guestName: 'Nok',
    adults: 2,
    youths: 1,
    totalPrice: 900,
  } as never;

  it('sends slip_overdue', async () => {
    const notifier = vi.fn().mockResolvedValue(undefined);
    const res = await sendOverdueSlipReminder(target, { notifier });
    expect(notifier).toHaveBeenCalledWith('slip_overdue', {
      id: 'b1',
      ticket_code: 'T-1',
      guest_name: 'Nok',
      adults: 2,
      youths: 1,
      total: 900,
    });
    expect(res).toEqual({ sent: true, skipped: null, error: null });
  });

  it('reports a missing notifier and client', async () => {
    const res = await sendOverdueSlipReminder(target, { client: null });
    expect(res).toEqual({
      sent: false,
      skipped: null,
      error: 'No notification transport or Supabase client configured.',
    });
  });

  it('uses the fixed text when the failure is not an Error', async () => {
    const notifier = vi.fn().mockRejectedValue('nope');
    const res = await sendOverdueSlipReminder(target, { notifier });
    expect(res.error).toBe('Overdue reminder failed');
  });
});

describe('createPaidBooking notification', () => {
  const params = {
    sessionId: 's1',
    adults: 2,
    youths: 1,
    guestName: 'Nok',
    guestContact: '0812345678',
    transferSlipPath: 'slip.png',
  };

  it('sends slip_uploaded', async () => {
    const { client } = clientWith(row());
    const notifier = vi.fn().mockResolvedValue(undefined);
    const res = await createPaidBooking(params, { client, notifier });
    expect(notifier).toHaveBeenCalledWith('slip_uploaded', {
      id: 'b1',
      ticket_code: 'T-1',
      guest_name: 'Nok',
      adults: 2,
      youths: 1,
      total: 1000,
    });
    expect(res.notificationDispatched).toBe(true);
  });

  it('uses the fixed text when the failure is not an Error', async () => {
    const { client } = clientWith(row());
    const notifier = vi.fn().mockRejectedValue('nope');
    const res = await createPaidBooking(params, { client, notifier });
    expect(res.notificationError).toBe('Host notification failed');
  });
});
