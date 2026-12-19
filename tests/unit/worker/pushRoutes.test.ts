import { describe, expect, it, vi } from 'vitest';
import type { SupabaseClient } from '@supabase/supabase-js';
import { app } from '../../../worker/api';
import {
  handlePushStatus,
  handleSubscribePush,
  handleUnsubscribePush,
  parseSubscribePayload,
  parseUnsubscribePayload,
} from '../../../worker/routes/push';
import { makeContext } from './fakes';
import { makeDeviceKeys, makeVapid } from './pushKeys';

const ENDPOINT = 'https://fcm.googleapis.com/fcm/send/abc';

describe('GET /api/push/status', () => {
  it('says push is off and gives no key without VAPID settings', async () => {
    const res = await app.request('/api/push/status', {}, {
      SUPABASE_URL: 'https://proj.supabase.co',
      SUPABASE_ANON_KEY: 'anon',
    } as never);
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ enabled: false, publicKey: null });
  });

  it('gives the public key, and only the public key, when push is on', async () => {
    const vapid = await makeVapid();
    const res = handlePushStatus(vapid as never);
    const body = await res.json();
    expect(body).toEqual({ enabled: true, publicKey: vapid.VAPID_PUBLIC_KEY });
    expect(JSON.stringify(body)).not.toContain(vapid.VAPID_PRIVATE_KEY);
  });

  it('refuses other methods with 405', async () => {
    const res = await app.request(
      '/api/push/status',
      { method: 'POST' },
      {} as never,
    );
    expect(res.status).toBe(405);
  });
});

describe('push routes need a token', () => {
  it.each(['/api/push/subscribe', '/api/push/unsubscribe'])(
    '%s gives 401',
    async (path) => {
      const res = await app.request(
        path,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: '{}',
        },
        {
          SUPABASE_URL: 'https://proj.supabase.co',
          SUPABASE_ANON_KEY: 'anon',
        } as never,
      );
      expect(res.status).toBe(401);
    },
  );
});

describe('parseSubscribePayload', () => {
  it('accepts a valid subscription and trims the label', async () => {
    const keys = await makeDeviceKeys();
    expect(
      parseSubscribePayload({
        endpoint: ENDPOINT,
        keys,
        deviceLabel: '  iPhone  ',
      }),
    ).toEqual({ endpoint: ENDPOINT, keys, deviceLabel: 'iPhone' });
  });

  it('refuses an endpoint that is not HTTPS or not on a push host', async () => {
    const keys = await makeDeviceKeys();
    for (const endpoint of [
      'http://fcm.googleapis.com/fcm/send/abc',
      'https://example.com/push',
      undefined,
    ]) {
      expect(typeof parseSubscribePayload({ endpoint, keys })).toBe('string');
    }
  });

  it('refuses malformed keys', () => {
    expect(
      typeof parseSubscribePayload({
        endpoint: ENDPOINT,
        keys: { p256dh: 'x', auth: 'y' },
      }),
    ).toBe('string');
    expect(typeof parseSubscribePayload({ endpoint: ENDPOINT })).toBe('string');
    expect(typeof parseSubscribePayload(null)).toBe('string');
  });
});

describe('parseUnsubscribePayload', () => {
  it('needs an endpoint', () => {
    expect(parseUnsubscribePayload({ endpoint: ENDPOINT })).toEqual({
      endpoint: ENDPOINT,
    });
    expect(typeof parseUnsubscribePayload({})).toBe('string');
  });
});

describe('handleSubscribePush', () => {
  const payload = async () => ({
    endpoint: ENDPOINT,
    keys: await makeDeviceKeys(),
    deviceLabel: 'Pixel',
  });

  it('saves through the save function under the caller token', async () => {
    const rpc = vi.fn(async () => ({ error: null }));
    const ctx = makeContext({ userId: 'u1', env: await makeVapid() });
    ctx.userClient = { rpc } as unknown as SupabaseClient;
    const p = await payload();

    const res = await handleSubscribePush(p, ctx);

    expect(res.status).toBe(200);
    expect(rpc).toHaveBeenCalledWith('save_push_subscription', {
      p_endpoint: ENDPOINT,
      p_p256dh: p.keys.p256dh,
      p_auth: p.keys.auth,
      p_device_label: 'Pixel',
    });
  });

  it('gives 503 and saves nothing while push is off', async () => {
    const rpc = vi.fn();
    const ctx = makeContext({ userId: 'u1' });
    ctx.userClient = { rpc } as unknown as SupabaseClient;

    const res = await handleSubscribePush(await payload(), ctx);

    expect(res.status).toBe(503);
    expect(rpc).not.toHaveBeenCalled();
  });

  it('gives 409 when the endpoint is saved with other keys', async () => {
    const ctx = makeContext({ userId: 'u1', env: await makeVapid() });
    ctx.userClient = {
      rpc: async () => ({ error: { code: 'PT409' } }),
    } as unknown as SupabaseClient;
    expect((await handleSubscribePush(await payload(), ctx)).status).toBe(409);
  });

  it('gives 500 when the save fails', async () => {
    const ctx = makeContext({ userId: 'u1', env: await makeVapid() });
    ctx.userClient = {
      rpc: async () => ({ error: { code: 'XX000' } }),
    } as unknown as SupabaseClient;
    expect((await handleSubscribePush(await payload(), ctx)).status).toBe(500);
  });
});

describe('handleUnsubscribePush', () => {
  it('deletes the row of that endpoint', async () => {
    const eq = vi.fn(async () => ({ error: null }));
    const ctx = makeContext({ userId: 'u1' });
    ctx.userClient = {
      from: () => ({ delete: () => ({ eq }) }),
    } as unknown as SupabaseClient;

    const res = await handleUnsubscribePush({ endpoint: ENDPOINT }, ctx);

    expect(res.status).toBe(200);
    expect(eq).toHaveBeenCalledWith('endpoint', ENDPOINT);
  });
});
