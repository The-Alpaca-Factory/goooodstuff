import { describe, expect, it, vi } from 'vitest';
import {
  handleHostVerification,
  parseHostVerificationPayload,
} from '../../../worker/routes/hostVerification';
import { makeContext } from './fakes';

const studio = {
  id: 's1',
  owner_id: 'owner',
  name: 'Studio One',
  primary_neighborhood: 'Ari',
  teaching_categories: ['Pottery'],
  custom_categories: [],
  verification_status: 'pending',
  rejection_note: null,
};
const profiles = [
  {
    id: 'owner',
    email: 'owner@example.com',
    display_name: 'Owner',
    is_admin: false,
  },
  { id: 'admin', email: 'admin@x.com', display_name: 'Admin', is_admin: true },
  { id: 'other', email: 'other@x.com', display_name: 'Other', is_admin: false },
];
// Goes through the same parse step as the route, so a bad body fails like it does over HTTP
const call = async (body: unknown, ctx: ReturnType<typeof makeContext>) => {
  const payload = parseHostVerificationPayload(body);
  return typeof payload === 'string'
    ? Response.json({ error: payload }, { status: 400 })
    : handleHostVerification(payload, ctx);
};

function as(userId: string, studioOverride = {}, extra = {}) {
  return makeContext({
    userId,
    userTables: { studios: [{ ...studio, ...studioOverride }], profiles },
    ...extra,
  });
}

describe('POST /api/notify/host-verification', () => {
  it('rejects bad input with 400', async () => {
    const ctx = as('owner');
    expect((await call({ event: 'nope', studioId: 's1' }, ctx)).status).toBe(
      400,
    );
    expect((await call({ event: 'host_applied' }, ctx)).status).toBe(400);
  });

  it('host_applied: owner gets a dry-run to the configured admin, never a payload address', async () => {
    const res = await call(
      {
        event: 'host_applied',
        studioId: 's1',
        adminEmail: 'victim@example.com',
      },
      as('owner'),
    );
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body).toEqual({
      sent: false,
      mode: 'dry-run',
      event: 'host_applied',
    });
    expect(JSON.stringify(body)).not.toContain('victim');
  });

  it('host_applied: sends to ADMIN_NOTIFICATION_EMAIL with studio data from the database', async () => {
    const fetchImpl = vi.fn(
      async () => new Response(JSON.stringify({ id: 'em_1' })),
    );
    const ctx = as(
      'owner',
      {},
      {
        env: {
          RESEND_API_KEY: 're_x',
          ADMIN_NOTIFICATION_EMAIL: 'ops@example.com',
        },
        fetchImpl: fetchImpl as unknown as typeof fetch,
      },
    );
    const res = await call(
      {
        event: 'host_applied',
        studioId: 's1',
        studioName: 'Spoofed',
        adminEmail: 'victim@example.com',
      },
      ctx,
    );
    expect(await res.json()).toEqual({
      sent: true,
      mode: 'resend',
      id: 'em_1',
      event: 'host_applied',
    });
    const sent = JSON.parse(
      (fetchImpl.mock.calls[0] as unknown as [string, RequestInit])[1]
        .body as string,
    );
    expect(sent.to).toEqual(['ops@example.com']);
    expect(sent.subject).toContain('Studio One');
    expect(sent.subject).not.toContain('Spoofed');
  });

  it('host_applied: 403 when the caller does not own the studio', async () => {
    const res = await call(
      { event: 'host_applied', studioId: 's1' },
      as('other'),
    );
    expect(res.status).toBe(403);
  });

  it('host_approved: non-admin gets 403', async () => {
    const res = await call(
      { event: 'host_approved', studioId: 's1' },
      as('owner', { verification_status: 'approved' }),
    );
    expect(res.status).toBe(403);
  });

  it('host_approved: admin sends to the owner email from the database', async () => {
    const fetchImpl = vi.fn(
      async () => new Response(JSON.stringify({ id: 'em_2' })),
    );
    const ctx = as(
      'admin',
      { verification_status: 'approved' },
      {
        env: { RESEND_API_KEY: 're_x' },
        fetchImpl: fetchImpl as unknown as typeof fetch,
      },
    );
    const res = await call(
      {
        event: 'host_approved',
        studioId: 's1',
        ownerEmail: 'victim@example.com',
      },
      ctx,
    );
    expect(res.status).toBe(200);
    const sent = JSON.parse(
      (fetchImpl.mock.calls[0] as unknown as [string, RequestInit])[1]
        .body as string,
    );
    expect(sent.to).toEqual(['owner@example.com']);
  });

  it('host_approved: 409 when the studio is not approved', async () => {
    expect(
      (await call({ event: 'host_approved', studioId: 's1' }, as('admin')))
        .status,
    ).toBe(409);
  });

  it('host_rejected: uses the stored rejection note, 404 for an unknown studio', async () => {
    const ok = await call(
      { event: 'host_rejected', studioId: 's1', rejectionNote: 'spoofed' },
      as('admin', {
        verification_status: 'rejected',
        rejection_note: 'Add photos',
      }),
    );
    expect(ok.status).toBe(200);
    expect(
      (await call({ event: 'host_rejected', studioId: 'nope' }, as('admin')))
        .status,
    ).toBe(404);
  });

  it('host_rejected: 400 when no note is stored', async () => {
    const res = await call(
      { event: 'host_rejected', studioId: 's1' },
      as('admin', { verification_status: 'rejected' }),
    );
    expect(res.status).toBe(400);
  });

  it('returns a generic 502 when Resend fails and logs the body', async () => {
    const error = vi.spyOn(console, 'error').mockImplementation(() => {});
    const fetchImpl = (async () =>
      new Response('bad to owner@example.com', {
        status: 422,
      })) as typeof fetch;
    const res = await call(
      { event: 'host_applied', studioId: 's1' },
      as('owner', {}, { env: { RESEND_API_KEY: 're_x' }, fetchImpl }),
    );
    expect(res.status).toBe(502);
    expect(JSON.stringify(await res.json())).not.toContain('owner@example.com');
    expect(error).toHaveBeenCalled();
    expect(JSON.stringify(error.mock.calls)).not.toContain('@');
    error.mockRestore();
  });
});

describe('Resend delivery (characterization)', () => {
  const send = (env: Record<string, string>, fetchImpl?: typeof fetch) =>
    call(
      { event: 'host_applied', studioId: 's1' },
      as('owner', {}, { env, fetchImpl }),
    );

  it('posts the exact Resend request with the default sender and both tags', async () => {
    const fetchImpl = vi.fn(
      async () => new Response(JSON.stringify({ id: 'em_1' })),
    );
    const res = await send(
      { RESEND_API_KEY: 're_x' },
      fetchImpl as unknown as typeof fetch,
    );
    expect(res.status).toBe(200);
    const [url, init] = fetchImpl.mock.calls[0] as unknown as [
      string,
      RequestInit,
    ];
    expect(url).toBe('https://api.resend.com/emails');
    expect(init.method).toBe('POST');
    expect(init.headers).toEqual({
      Authorization: 'Bearer re_x',
      'Content-Type': 'application/json',
    });
    const body = JSON.parse(init.body as string);
    expect(body.from).toBe('Goooodstuff <hello@goooodstuff.th>');
    expect(body.to).toEqual(['admin@goooodstuff.th']);
    expect(body.tags).toEqual([
      { name: 'flow', value: 'host-verification' },
      { name: 'event', value: 'host_applied' },
    ]);
    expect(Object.keys(body).sort()).toEqual(
      ['from', 'html', 'subject', 'tags', 'text', 'to'].sort(),
    );
  });

  it('reads the sender from RESEND_FROM_EMAIL, not EMAIL_FROM, and trims it', async () => {
    const fetchImpl = vi.fn(async () => new Response(JSON.stringify({})));
    await send(
      {
        RESEND_API_KEY: 're_x',
        RESEND_FROM_EMAIL: '  B <b@x.com> ',
        EMAIL_FROM: 'A <a@x.com>',
      },
      fetchImpl as unknown as typeof fetch,
    );
    const body = JSON.parse(
      (fetchImpl.mock.calls[0] as unknown as [string, RequestInit])[1]
        .body as string,
    );
    expect(body.from).toBe('B <b@x.com>');
  });

  it('trims the API key and treats a blank key as dry-run', async () => {
    const fetchImpl = vi.fn(async () => new Response(JSON.stringify({})));
    await send(
      { RESEND_API_KEY: ' re_x ' },
      fetchImpl as unknown as typeof fetch,
    );
    const init = (
      fetchImpl.mock.calls[0] as unknown as [string, RequestInit]
    )[1];
    expect((init.headers as Record<string, string>).Authorization).toBe(
      'Bearer re_x',
    );
    const blank = await send({ RESEND_API_KEY: '   ' });
    expect(await blank.json()).toEqual({
      sent: false,
      mode: 'dry-run',
      event: 'host_applied',
    });
  });

  it('returns id null when Resend answers 200 with an unreadable body', async () => {
    const res = await send(
      { RESEND_API_KEY: 're_x' },
      (async () => new Response('not json')) as typeof fetch,
    );
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({
      sent: true,
      mode: 'resend',
      id: null,
      event: 'host_applied',
    });
  });

  it('returns the pinned 502 body and logs route, event, status and error name', async () => {
    const error = vi.spyOn(console, 'error').mockImplementation(() => {});
    const res = await send(
      { RESEND_API_KEY: 're_x' },
      (async () =>
        new Response(JSON.stringify({ name: 'validation_error' }), {
          status: 422,
        })) as typeof fetch,
    );
    expect(res.status).toBe(502);
    expect(await res.json()).toEqual({
      sent: false,
      mode: 'resend',
      error: 'Resend API error (422)',
    });
    expect(JSON.parse(error.mock.calls[0][0] as string)).toMatchObject({
      message: 'resend error',
      route: 'host-verification',
      event: 'host_applied',
      status: 422,
      resendError: 'validation_error',
    });
    error.mockRestore();
  });

  it('lets a fetch exception propagate (no try/catch today)', async () => {
    await expect(
      send({ RESEND_API_KEY: 're_x' }, (async () => {
        throw new Error('network down');
      }) as typeof fetch),
    ).rejects.toThrow('network down');
  });
});
