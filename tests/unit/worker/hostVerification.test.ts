import { describe, expect, it, vi } from 'vitest';
import { handleHostVerification } from '../../../worker/routes/hostVerification';
import { makeContext, postJson } from './fakes';

const applied = {
  event: 'host_applied',
  studioName: 'Studio One',
  ownerEmail: 'owner@example.com',
};

describe('POST /api/notify/host-verification', () => {
  it('rejects bad input with 400', async () => {
    const ctx = makeContext({ userId: 'u1' });
    expect(
      (await handleHostVerification(postJson({ event: 'nope' }), ctx)).status,
    ).toBe(400);
    expect(
      (
        await handleHostVerification(
          postJson({ ...applied, studioName: ' ' }),
          ctx,
        )
      ).status,
    ).toBe(400);
  });

  it('lets any signed-in user send host_applied and dry-runs without a Resend key', async () => {
    const res = await handleHostVerification(
      postJson(applied),
      makeContext({ userId: 'u1' }),
    );
    expect(res.status).toBe(200);
    expect(await res.json()).toMatchObject({
      sent: false,
      mode: 'dry-run',
      to: 'admin@goooodstuff.th',
    });
  });

  it('forbids host_approved for a non-admin', async () => {
    const ctx = makeContext({
      userId: 'u1',
      userTables: { profiles: [{ id: 'u1', is_admin: false }] },
    });
    const res = await handleHostVerification(
      postJson({ ...applied, event: 'host_approved' }),
      ctx,
    );
    expect(res.status).toBe(403);
  });

  it('forbids host_rejected when RLS hides the profile', async () => {
    const ctx = makeContext({ userId: 'u1' });
    const res = await handleHostVerification(
      postJson({
        ...applied,
        event: 'host_rejected',
        rejectionNote: 'Add photos',
      }),
      ctx,
    );
    expect(res.status).toBe(403);
  });

  it('allows host_approved for an admin', async () => {
    const ctx = makeContext({
      userId: 'admin',
      userTables: { profiles: [{ id: 'admin', is_admin: true }] },
    });
    const res = await handleHostVerification(
      postJson({ ...applied, event: 'host_approved' }),
      ctx,
    );
    expect(res.status).toBe(200);
    expect(await res.json()).toMatchObject({ to: 'owner@example.com' });
  });

  it('sends through Resend when the key is set', async () => {
    const fetchImpl = vi.fn(
      async () => new Response(JSON.stringify({ id: 'em_1' })),
    ) as unknown as typeof fetch;
    const ctx = makeContext({
      userId: 'u1',
      env: { RESEND_API_KEY: 're_x' },
      fetchImpl,
    });
    const res = await handleHostVerification(postJson(applied), ctx);
    expect(await res.json()).toMatchObject({
      sent: true,
      mode: 'resend',
      id: 'em_1',
    });
    expect(fetchImpl).toHaveBeenCalledOnce();
  });

  it('returns 502 when Resend fails', async () => {
    const fetchImpl = (async () =>
      new Response('boom', { status: 500 })) as typeof fetch;
    const ctx = makeContext({
      userId: 'u1',
      env: { RESEND_API_KEY: 're_x' },
      fetchImpl,
    });
    expect((await handleHostVerification(postJson(applied), ctx)).status).toBe(
      502,
    );
  });
});
