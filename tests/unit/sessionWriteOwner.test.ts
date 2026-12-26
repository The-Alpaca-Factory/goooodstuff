import { describe, expect, it, vi } from 'vitest';
import type { DbClient } from '../../src/lib/supabase';

vi.mock('../../src/lib/supabase', () => ({ supabase: null }));

const { submitStudioVerification } =
  await import('../../src/services/studioService');
const { submitListingReview } =
  await import('../../src/services/reviewsService');
const { markNotificationRead, markAllNotificationsRead } =
  await import('../../src/services/notificationsService');
const { NOT_OWNER_ERROR } = await import('../../src/services/serviceHelpers');

// The session is User B's; User A pressed the button
function clientOfB() {
  const rpc = vi.fn(async () => ({ data: null, error: null }));
  const from = vi.fn();
  const client = {
    rpc,
    from,
    auth: {
      getSession: async () => ({
        data: { session: { user: { id: 'b' } } },
        error: null,
      }),
    },
  } as unknown as DbClient;
  return { client, rpc, from };
}

describe('a write of another User is refused (#788)', () => {
  it('Host verification submit', async () => {
    const { client, rpc, from } = clientOfB();
    const res = await submitStudioVerification(
      'a',
      { verificationLink: 'https://instagram.com/a', contact: '0891112233' },
      { client },
    );
    expect(res.error).toMatch(/sign in/i);
    expect(res.studio).toBeNull();
    expect(from).not.toHaveBeenCalled();
    expect(rpc).not.toHaveBeenCalled();
  });

  it('Review submit', async () => {
    const { client, rpc } = clientOfB();
    const res = await submitListingReview('a', 'l1', 5, 'Good', client);
    expect(res).toEqual({ review: null, error: NOT_OWNER_ERROR });
    expect(rpc).not.toHaveBeenCalled();
  });

  it('Mark one notification as read', async () => {
    const { client, rpc } = clientOfB();
    expect(await markNotificationRead('a', 'n1', client)).toEqual({
      error: NOT_OWNER_ERROR,
    });
    expect(rpc).not.toHaveBeenCalled();
  });

  it('Mark all notifications as read', async () => {
    const { client, rpc } = clientOfB();
    expect(await markAllNotificationsRead('a', client)).toEqual({
      error: NOT_OWNER_ERROR,
    });
    expect(rpc).not.toHaveBeenCalled();
  });
});

function clientOfNobody() {
  return {
    rpc: vi.fn(),
    from: vi.fn(),
    auth: {
      getSession: async () => ({ data: { session: null }, error: null }),
    },
  } as unknown as DbClient;
}

describe('a write with nobody signed in (#788)', () => {
  it('gives the sign-in message, not the silent one', async () => {
    const client = clientOfNobody();
    expect((await submitListingReview('a', 'l1', 5, '', client)).error).toBe(
      'Authentication required to submit a review',
    );
    expect((await markAllNotificationsRead('a', client)).error).toBe(
      'Please sign in to mark notifications as read.',
    );
  });
});
