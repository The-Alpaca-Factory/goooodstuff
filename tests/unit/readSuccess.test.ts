import { describe, expect, it } from 'vitest';
import { readSuccess } from '../../src/lib/notificationApi';

describe('readSuccess', () => {
  it('throws the Worker error message from { ok: false, error }', async () => {
    const res = Response.json(
      { ok: false, error: 'Not allowed to send this notification' },
      { status: 403 },
    );
    await expect(readSuccess(res)).rejects.toThrow(
      'Not allowed to send this notification',
    );
  });

  it('falls back to the status when the body has no message', async () => {
    await expect(
      readSuccess(new Response('oops', { status: 502 })),
    ).rejects.toThrow('Notification failed (502)');
  });

  it('returns the body of a successful response', async () => {
    await expect(
      readSuccess(Response.json({ sent: true, mode: 'resend' })),
    ).resolves.toEqual({ sent: true, mode: 'resend' });
  });
});
