import { describe, expect, it, vi } from 'vitest';

vi.mock('../../../worker/auth', () => ({
  readBearerToken: () => 't',
  verifyAccessToken: async () => 'user-1',
}));

const { handleApiRequest } = await import('../../../worker/api');

const env = {
  SUPABASE_URL: 'https://proj.supabase.co',
  SUPABASE_ANON_KEY: 'anon',
  FLAG_OVERRIDES: 'slip-check=true',
  SLIP_CHECK_QUEUE: {},
} as unknown as Parameters<typeof handleApiRequest>[1];

const ROUTES: [string, (id: string) => [string, object]][] = [
  ['verify-slip', (id) => [`/api/bookings/${id}/verify-slip`, {}]],
  [
    'booking-lifecycle',
    (id) => [
      '/api/notify/booking-lifecycle',
      { event: 'slip_uploaded', bookingId: id },
    ],
  ],
];

const MALFORMED = [
  'abc',
  '123',
  '00000000-0000-0000-0000-00000000000',
  '00000000-0000-0000-0000-000000000000x',
  'g0000000-0000-0000-0000-000000000000',
];

async function send(path: string, body: object) {
  // A database that answers "no such row", and records each request
  const database = vi.fn(async () => Response.json([]));
  vi.stubGlobal('fetch', database);
  const response = await handleApiRequest(
    new Request(`https://example.test${path}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    }),
    env,
  );
  vi.unstubAllGlobals();
  return { response, database };
}

describe.each(ROUTES)('%s with a Booking id', (_name, request) => {
  it.each(MALFORMED)('answers 404 for %s and asks no database', async (id) => {
    const { response, database } = await send(...request(id));
    expect(response.status).toBe(404);
    expect(await response.json()).toMatchObject({
      error: 'Booking not found',
    });
    expect(database).not.toHaveBeenCalled();
  });

  it('reads the database for a UUID in either case', async () => {
    const { database } = await send(
      ...request('3F2504E0-4f89-11d3-9a0c-0305e82c3301'),
    );
    expect(database).toHaveBeenCalled();
  });
});
