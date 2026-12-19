import { describe, expect, it, vi } from 'vitest';
import type { DbClient } from '../../src/lib/supabase';
import { createFreeBooking } from '../../src/services/bookingsService';

const row = {
  id: 'b1',
  ticket_code: 'T-1',
  guest_name: 'Nok',
  guest_contact: '0812345678',
  adults: 1,
  youths: 0,
  total: 0,
  status: 'confirmed',
};
const client = (data: unknown, error: { message: string } | null = null) =>
  ({ rpc: vi.fn(async () => ({ data, error })) }) as unknown as DbClient;
const params = {
  sessionId: 's1',
  adults: 1,
  youths: 0,
  guestName: 'Nok',
  guestContact: '0812345678',
};

describe('createFreeBooking notification', () => {
  it('tells the Worker about the confirmed free Booking', async () => {
    const notifier = vi.fn(async () => {});
    const result = await createFreeBooking(params, client(row), notifier);
    expect(result.error).toBeNull();
    expect(notifier).toHaveBeenCalledWith(
      'free_booking_confirmed',
      expect.objectContaining({ id: 'b1' }),
    );
  });

  it('keeps the Booking when the notification fails', async () => {
    const notifier = vi.fn(async () => {
      throw new Error('Worker down');
    });
    const result = await createFreeBooking(params, client(row), notifier);
    expect(result.booking?.id).toBe('b1');
    expect(result.error).toBeNull();
  });

  it('sends nothing when the Booking fails', async () => {
    const notifier = vi.fn(async () => {});
    await createFreeBooking(params, client(null, { message: 'x' }), notifier);
    expect(notifier).not.toHaveBeenCalled();
  });
});
