import { describe, expect, it, vi } from 'vitest';

const post = vi.fn();

vi.mock('../../src/lib/supabase', () => ({ supabase: null }));
vi.mock('../../src/lib/notificationApi', () => ({
  createApiClient: () => ({
    api: { account: { 'delete-empty': { $post: post } } },
  }),
}));

const { deleteEmptyUser } =
  await import('../../src/services/deleteEmptyUserService');

describe('deleteEmptyUser', () => {
  it.each([
    [200, null],
    [409, 'user_not_empty'],
    [401, 'failed'],
    [429, 'failed'],
    [500, 'failed'],
  ])('maps status %i', async (status, error) => {
    post.mockResolvedValue({ ok: status === 200, status });
    expect(await deleteEmptyUser()).toEqual({ error });
  });

  it('fails without throwing when the request does not get through', async () => {
    post.mockRejectedValue(new TypeError('offline'));
    expect(await deleteEmptyUser()).toEqual({ error: 'failed' });
  });
});
