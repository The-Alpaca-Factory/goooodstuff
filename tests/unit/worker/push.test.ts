import { afterEach, describe, expect, it, vi } from 'vitest';
import type { SupabaseClient } from '@supabase/supabase-js';
import {
  deliverPush,
  isAllowedPushEndpoint,
  readPushConfig,
  sendPush,
} from '../../../worker/push';
import { makeDeviceKeys, makeVapid } from './pushKeys';

const MESSAGE = {
  title: 'Booking confirmed',
  body: 'Your class on Saturday is confirmed.',
  path: '/booking/abc/ticket',
  tag: 'booking-abc',
};

interface Device {
  id: string;
  endpoint: string;
  p256dh: string;
  auth: string;
}

// Stands in for the service client: records deletes and updates by id
function fakeDb(devices: Device[], readError: { code: string } | null = null) {
  const deleted: string[] = [];
  const updated: string[] = [];
  const db = {
    from: (table: string) => {
      if (table !== 'push_subscriptions') throw new Error(`table ${table}`);
      return {
        select: () => ({
          eq: () => ({
            limit: async () => ({
              data: readError ? null : devices,
              error: readError,
            }),
          }),
        }),
        delete: () => ({
          eq: async (_column: string, id: string) => {
            deleted.push(id);
            return { error: null };
          },
        }),
        update: () => ({
          eq: async (_column: string, id: string) => {
            updated.push(id);
            return { error: null };
          },
        }),
      };
    },
  } as unknown as SupabaseClient;
  return { db, deleted, updated };
}

async function device(
  id: string,
  host = 'fcm.googleapis.com',
): Promise<Device> {
  return {
    id,
    endpoint: `https://${host}/fcm/send/${id}-secret-token`,
    ...(await makeDeviceKeys()),
  };
}

const respond = (...statuses: number[]) => {
  const queue = [...statuses];
  return vi.fn(
    async () => new Response(null, { status: queue.shift() ?? 201 }),
  );
};

afterEach(() => vi.restoreAllMocks());

describe('isAllowedPushEndpoint', () => {
  it.each([
    'https://fcm.googleapis.com/fcm/send/abc',
    'https://updates.push.services.mozilla.com/wpush/v2/abc',
    'https://web.push.apple.com/abc',
    'https://us-east-1.push.apple.com/abc',
    'https://par02p.notify.windows.com/w/?token=abc',
  ])('accepts %s', (endpoint) => {
    expect(isAllowedPushEndpoint(endpoint)).toBe(true);
  });

  it.each([
    'http://fcm.googleapis.com/fcm/send/abc',
    'https://example.com/push',
    'https://fcm.googleapis.com.evil.test/abc',
    'https://evilfcm.googleapis.com/abc',
    'https://evil.test/web.push.apple.com',
    'https://user:pw@fcm.googleapis.com/abc',
    'https://fcm.googleapis.com:8443/abc',
    'https://127.0.0.1/abc',
    'ftp://fcm.googleapis.com/abc',
    'not a url',
    '',
    42,
    null,
  ])('refuses %s', (endpoint) => {
    expect(isAllowedPushEndpoint(endpoint)).toBe(false);
  });
});

describe('readPushConfig', () => {
  it('is off unless all three settings are set', () => {
    expect(readPushConfig({})).toBeNull();
    expect(
      readPushConfig({ VAPID_PUBLIC_KEY: 'a', VAPID_PRIVATE_KEY: 'b' }),
    ).toBeNull();
    expect(
      readPushConfig({
        VAPID_PUBLIC_KEY: 'a',
        VAPID_PRIVATE_KEY: 'b',
        VAPID_SUBJECT: ' ',
      }),
    ).toBeNull();
  });
});

describe('deliverPush', () => {
  it('sends an encrypted message to a device and records last use', async () => {
    const vapid = await makeVapid();
    const d = await device('one');
    const { db, deleted, updated } = fakeDb([d]);
    const fetchImpl = respond(201);

    await deliverPush(
      { env: { ...vapid } as never, fetch: fetchImpl as never, db },
      'user-1',
      MESSAGE,
      { retryDelayMs: 0 },
    );

    expect(fetchImpl).toHaveBeenCalledTimes(1);
    const [url, init] = fetchImpl.mock.calls[0] as unknown as [
      string,
      RequestInit & { headers: Record<string, string> },
    ];
    expect(url).toBe(d.endpoint);
    expect(init.method).toBe('post');
    expect(init.headers['content-encoding']).toBe('aes128gcm');
    expect(init.headers.authorization).toMatch(/^vapid /);
    expect(updated).toEqual(['one']);
    expect(deleted).toEqual([]);
  });

  it.each([404, 410])('deletes the subscription on %i', async (status) => {
    const vapid = await makeVapid();
    const { db, deleted, updated } = fakeDb([await device('gone')]);
    const fetchImpl = respond(status);

    await deliverPush(
      { env: { ...vapid } as never, fetch: fetchImpl as never, db },
      'user-1',
      MESSAGE,
      { retryDelayMs: 0 },
    );

    expect(fetchImpl).toHaveBeenCalledTimes(1);
    expect(deleted).toEqual(['gone']);
    expect(updated).toEqual([]);
  });

  it('retries a 5xx once and succeeds', async () => {
    const vapid = await makeVapid();
    const { db, deleted, updated } = fakeDb([await device('retry')]);
    const fetchImpl = respond(503, 201);

    await deliverPush(
      { env: { ...vapid } as never, fetch: fetchImpl as never, db },
      'user-1',
      MESSAGE,
      { retryDelayMs: 0 },
    );

    expect(fetchImpl).toHaveBeenCalledTimes(2);
    expect(updated).toEqual(['retry']);
    expect(deleted).toEqual([]);
  });

  it('gives up after one retry and keeps the subscription', async () => {
    const vapid = await makeVapid();
    const { db, deleted } = fakeDb([await device('down')]);
    const fetchImpl = respond(500, 500, 500);
    vi.spyOn(console, 'error').mockImplementation(() => {});

    await deliverPush(
      { env: { ...vapid } as never, fetch: fetchImpl as never, db },
      'user-1',
      MESSAGE,
      { retryDelayMs: 0 },
    );

    expect(fetchImpl).toHaveBeenCalledTimes(2);
    expect(deleted).toEqual([]);
  });

  it('does not retry a 4xx other than 404, 410 and 429', async () => {
    const vapid = await makeVapid();
    const { db, deleted } = fakeDb([await device('bad')]);
    const fetchImpl = respond(403);
    vi.spyOn(console, 'error').mockImplementation(() => {});

    await deliverPush(
      { env: { ...vapid } as never, fetch: fetchImpl as never, db },
      'user-1',
      MESSAGE,
      { retryDelayMs: 0 },
    );

    expect(fetchImpl).toHaveBeenCalledTimes(1);
    expect(deleted).toEqual([]);
  });

  it('logs a failure with no endpoint, key or message text', async () => {
    const vapid = await makeVapid();
    const d = await device('quiet');
    const { db } = fakeDb([d]);
    const errors = vi.spyOn(console, 'error').mockImplementation(() => {});
    const warns = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const fetchImpl = vi.fn(async () => {
      throw new Error(`connect failed ${d.endpoint}`);
    });

    await deliverPush(
      { env: { ...vapid } as never, fetch: fetchImpl as never, db },
      'user-1',
      MESSAGE,
      { retryDelayMs: 0 },
    );

    const logged = [...errors.mock.calls, ...warns.mock.calls]
      .flat()
      .join('\n');
    expect(logged).toContain('push send failed');
    for (const secret of [
      d.endpoint,
      'secret-token',
      d.p256dh,
      d.auth,
      vapid.VAPID_PRIVATE_KEY,
      MESSAGE.title,
      MESSAGE.body,
    ]) {
      expect(logged).not.toContain(secret);
    }
  });

  it('does not follow a redirect and treats a 3xx as a failure', async () => {
    const vapid = await makeVapid();
    const { db, deleted, updated } = fakeDb([await device('redir')]);
    const fetchImpl = respond(307);
    const errors = vi.spyOn(console, 'error').mockImplementation(() => {});

    await deliverPush(
      { env: { ...vapid } as never, fetch: fetchImpl as never, db },
      'user-1',
      MESSAGE,
      { retryDelayMs: 0 },
    );

    expect(fetchImpl).toHaveBeenCalledTimes(1);
    expect(fetchImpl.mock.calls[0][1]).toMatchObject({ redirect: 'manual' });
    expect(deleted).toEqual([]);
    expect(updated).toEqual([]);
    expect(errors.mock.calls.flat().join('\n')).not.toContain('secret-token');
  });

  it('skips a stored endpoint that is not on the allowed list', async () => {
    const vapid = await makeVapid();
    const bad = { ...(await device('bad')), endpoint: 'https://evil.test/x' };
    const { db } = fakeDb([bad]);
    const fetchImpl = respond(201);
    vi.spyOn(console, 'warn').mockImplementation(() => {});

    await deliverPush(
      { env: { ...vapid } as never, fetch: fetchImpl as never, db },
      'user-1',
      MESSAGE,
      { retryDelayMs: 0 },
    );

    expect(fetchImpl).not.toHaveBeenCalled();
  });

  it('sends to every device of the User', async () => {
    const vapid = await makeVapid();
    const { db, updated } = fakeDb([
      await device('a'),
      await device('b', 'updates.push.services.mozilla.com'),
    ]);
    const fetchImpl = respond(201, 201);

    await deliverPush(
      { env: { ...vapid } as never, fetch: fetchImpl as never, db },
      'user-1',
      MESSAGE,
      { retryDelayMs: 0 },
    );

    expect(fetchImpl).toHaveBeenCalledTimes(2);
    expect(updated.sort()).toEqual(['a', 'b']);
  });

  it('does nothing for a User with no devices', async () => {
    const vapid = await makeVapid();
    const { db } = fakeDb([]);
    const fetchImpl = respond(201);

    await deliverPush(
      { env: { ...vapid } as never, fetch: fetchImpl as never, db },
      'user-1',
      MESSAGE,
    );

    expect(fetchImpl).not.toHaveBeenCalled();
  });

  it('does not throw when the read fails', async () => {
    const vapid = await makeVapid();
    const { db } = fakeDb([], { code: 'PGRST000' });
    vi.spyOn(console, 'error').mockImplementation(() => {});

    await expect(
      deliverPush(
        { env: { ...vapid } as never, fetch: respond() as never, db },
        'user-1',
        MESSAGE,
      ),
    ).resolves.toBeUndefined();
  });

  it('does nothing and logs nothing without VAPID keys', async () => {
    const { db } = fakeDb([await device('x')]);
    const fetchImpl = respond(201);
    const spies = (['log', 'info', 'warn', 'error'] as const).map((level) =>
      vi.spyOn(console, level).mockImplementation(() => {}),
    );

    await deliverPush(
      { env: {} as never, fetch: fetchImpl as never, db },
      'u',
      MESSAGE,
    );

    expect(fetchImpl).not.toHaveBeenCalled();
    for (const spy of spies) expect(spy).not.toHaveBeenCalled();
  });
});

describe('sendPush', () => {
  it('schedules the work with waitUntil and returns at once', async () => {
    const vapid = await makeVapid();
    const { db } = fakeDb([await device('w')]);
    const fetchImpl = respond(201);
    const waitUntil = vi.fn();

    sendPush(
      {
        env: { ...vapid } as never,
        fetch: fetchImpl as never,
        createServiceClient: () => db,
        waitUntil,
      },
      'user-1',
      MESSAGE,
    );

    expect(waitUntil).toHaveBeenCalledTimes(1);
    await waitUntil.mock.calls[0][0];
    expect(fetchImpl).toHaveBeenCalledTimes(1);
  });

  it('schedules nothing and logs nothing without VAPID keys', () => {
    const waitUntil = vi.fn();
    const spies = (['log', 'info', 'warn', 'error'] as const).map((level) =>
      vi.spyOn(console, level).mockImplementation(() => {}),
    );

    sendPush(
      {
        env: {} as never,
        fetch: respond() as never,
        createServiceClient: () => fakeDb([]).db,
        waitUntil,
      },
      'user-1',
      MESSAGE,
    );

    expect(waitUntil).not.toHaveBeenCalled();
    for (const spy of spies) expect(spy).not.toHaveBeenCalled();
  });
});

describe('payloadFor kind', () => {
  const message = { title: 't', body: 'b', path: '/', tag: 'booking-abc' };

  it('carries a plain kind name', async () => {
    const { payloadFor } = await import('../../../worker/push');
    expect(payloadFor({ ...message, kind: 'booking_confirmed' })).toMatchObject(
      { kind: 'booking_confirmed' },
    );
  });

  it('drops a kind that could hold an ID or text', async () => {
    const { payloadFor } = await import('../../../worker/push');
    expect(payloadFor({ ...message, kind: 'booking-123' })).not.toHaveProperty(
      'kind',
    );
    expect(
      payloadFor({ ...message, kind: 'made_up' as never }),
    ).not.toHaveProperty('kind');
    expect(payloadFor(message)).not.toHaveProperty('kind');
  });
});
