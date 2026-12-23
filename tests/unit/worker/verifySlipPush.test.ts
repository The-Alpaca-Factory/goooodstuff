import { beforeEach, describe, expect, it, vi } from 'vitest';

const sendPush = vi.hoisted(() => vi.fn());
vi.mock('../../../worker/push', () => ({
  sendPush,
  isPushEnabled: () => true,
}));
// The pushes go out after the response, once the language is read
const settle = () => new Promise((resolve) => setTimeout(resolve));

import { handleVerifySlip } from '../../../worker/routes/verifySlip';
import type { RouteContext } from '../../../worker/types';

const tables: Record<string, Record<string, unknown>> = {
  bookings: {
    id: 'b1',
    status: 'pending_verification',
    payment_method: 'promptpay',
    transfer_slip_path: 'u1/slip.jpg',
    slip_replaced_at: null,
    guest_user_id: 'u1',
    studio_id: 's1',
    listing_id: 'l1',
    session_id: 'x1',
  },
  studios: { owner_id: 'host1' },
  listings: { title: 'Muay Thai Class', slug: 'muay-thai' },
  sessions: { starts_at: '2026-12-20T03:00:00Z' },
};

function route(sendFails: boolean) {
  const send = vi.fn(async () => {
    if (sendFails) throw new Error('queue down');
  });
  const from = (table: string) => {
    const builder = {
      select: () => builder,
      eq: () => builder,
      maybeSingle: async () => ({ data: tables[table] ?? null, error: null }),
    };
    return builder;
  };
  return {
    env: { FLAG_OVERRIDES: 'slip-check=true', SLIP_CHECK_QUEUE: { send } },
    userId: 'u1',
    userClient: { from, rpc: async () => ({ data: 'job1', error: null }) },
    createServiceClient: null,
    fetch,
    waitUntil: () => {},
  } as unknown as RouteContext;
}

describe('handleVerifySlip push', () => {
  beforeEach(() => {
    sendPush.mockReset();
  });

  it('tells the Host about the pending slip when the queue send fails', async () => {
    const error = vi.spyOn(console, 'error').mockImplementation(() => {});
    const res = await handleVerifySlip('b1', null, route(true));
    expect(res.status).toBe(503);
    await settle();
    expect(sendPush).toHaveBeenCalledTimes(1);
    expect(sendPush.mock.calls[0][1]).toBe('host1');
    expect(sendPush.mock.calls[0][2]).toMatchObject({
      title: 'Transfer Slip to review',
      tag: 'slip_uploaded:b1',
      path: '/host/muay-thai/guests',
    });
    error.mockRestore();
  });

  it('sends nothing when the check is queued', async () => {
    const res = await handleVerifySlip('b1', null, route(false));
    expect(res.status).toBe(202);
    await settle();
    expect(sendPush).not.toHaveBeenCalled();
  });
});
