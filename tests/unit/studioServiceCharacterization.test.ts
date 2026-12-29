import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { EmailSendResult } from '../../src/lib/emailTransport';
import {
  buildHostVerificationEmail,
  type HostVerificationEvent,
} from '../../src/lib/hostVerificationEmail';
import { submitStudioVerification } from '../../src/services/studioService';
import {
  fail,
  ok,
  recordingClient,
  type Outcome,
  type RecordedCall,
} from './fakes/recordingClient';

const notifyPost = vi.fn();
vi.mock('../../src/lib/notificationApi', () => ({
  createApiClient: () => ({
    api: { notify: { 'host-verification': { $post: notifyPost } } },
  }),
  readSuccess: async (res: unknown) => res,
}));

const base = {
  studioId: 's1',
  studioName: 'Ari <Clay> & "Co"',
  ownerEmail: 'ploy@example.com',
  ownerName: ' Ploy <b> ',
  adminEmail: ' admin@goooodstuff.th ',
};

describe('buildHostVerificationEmail', () => {
  it('pins the host_applied message', () => {
    expect(
      buildHostVerificationEmail({
        ...base,
        event: 'host_applied',
        primaryNeighborhood: ' Ari ',
        teachingCategories: ['Craft'],
        customCategories: ['Raku'],
        isResubmission: true,
      }),
    ).toMatchSnapshot();
    expect(
      buildHostVerificationEmail({
        ...base,
        event: 'host_applied',
        ownerEmail: null,
        ownerName: undefined,
      }),
    ).toMatchSnapshot();
  });

  it('pins the host_approved and host_rejected messages', () => {
    expect(
      buildHostVerificationEmail({ ...base, event: 'host_approved' }),
    ).toMatchSnapshot();
    expect(
      buildHostVerificationEmail({
        ...base,
        event: 'host_rejected',
        rejectionNote: ' Need <i>photos</i> ',
      }),
    ).toMatchSnapshot();
    expect(
      buildHostVerificationEmail({ ...base, event: 'host_rejected' }),
    ).toMatchSnapshot();
  });

  it('returns null without a recipient', () => {
    expect(
      buildHostVerificationEmail({
        ...base,
        event: 'host_applied',
        adminEmail: ' ',
      }),
    ).toBeNull();
    for (const event of [
      'host_approved',
      'host_rejected',
    ] as HostVerificationEvent[]) {
      expect(
        buildHostVerificationEmail({ ...base, event, ownerEmail: ' ' }),
      ).toBeNull();
      expect(
        buildHostVerificationEmail({ ...base, event, ownerEmail: null }),
      ).toBeNull();
    }
  });
});

const STUDIO = {
  id: 's1',
  owner_id: 'u1',
  name: 'Ari Clay',
  primary_neighborhood: 'Ari',
  teaching_categories: ['Craft'],
  custom_categories: [],
  verification_status: 'unverified',
};
const STUDIO_SELECT =
  'id, owner_id, name, slug, bio, photo_url, primary_neighborhood, teaching_categories, custom_categories, social_links, hosts, verification_status, verified_at, default_meeting_point, default_meeting_note, default_google_maps_url, created_at, updated_at';
const INPUT = {
  verificationLink: ' https://instagram.com/ariclay ',
  verificationNote: ' Open weekends ',
  contact: ' 089-111-2233 ',
};

function responder(
  o: {
    studio?: Outcome;
    profile?: Outcome;
    profileUpdate?: Outcome;
    studioUpdate?: Outcome;
    rpc?: Outcome;
  } = {},
) {
  return (call: RecordedCall): Outcome | undefined => {
    const first = call.ops[0]?.[0];
    if (call.target === 'from:studios' && first === 'select') {
      return o.studio ?? ok(STUDIO);
    }
    if (call.target === 'from:profiles' && first === 'select') {
      return o.profile ?? ok({ display_name: ' Ploy ', email: 'p@x.co' });
    }
    if (call.target === 'from:profiles') return o.profileUpdate;
    if (call.target === 'from:studios') {
      return (
        o.studioUpdate ?? ok({ ...STUDIO, verification_status: 'pending' })
      );
    }
    if (call.target === 'rpc:get_studio_private_fields') return o.rpc;
    return undefined;
  };
}

const sequence = (calls: RecordedCall[]) =>
  calls.map((c) => `${c.target}:${c.ops.map(([n]) => n).join('.')}`);
const skipped = { sent: false, mode: 'skipped' };

beforeEach(() => notifyPost.mockReset());

describe('submitStudioVerification', () => {
  it('runs the calls in order and sends the host_applied email', async () => {
    const send = vi.fn(async (): Promise<EmailSendResult> => ({
      id: 'e1',
      provider: 'mock',
      acceptedAt: 'now',
    }));
    const { client, calls } = recordingClient(responder());
    const res = await submitStudioVerification('u1', INPUT, {
      client,
      emailTransport: { send },
      adminEmail: 'admin@x.co',
    });
    expect(res.error).toBeNull();
    expect(res.studio).toMatchObject({
      id: 's1',
      verification_status: 'pending',
    });
    expect(res.notification).toEqual({ sent: true, mode: 'mock' });
    expect(sequence(calls)).toEqual([
      'from:studios:select.eq.maybeSingle',
      'from:profiles:select.eq.maybeSingle',
      'from:profiles:update.eq',
      'from:studios:update.eq.eq.select.single',
      'rpc:get_studio_private_fields:args',
    ]);
    expect(calls[0].ops).toStrictEqual([
      ['select', [STUDIO_SELECT]],
      ['eq', ['owner_id', 'u1']],
      ['maybeSingle', []],
    ]);
    expect(calls[1].ops).toStrictEqual([
      ['select', ['display_name, email']],
      ['eq', ['id', 'u1']],
      ['maybeSingle', []],
    ]);
    expect(calls[2].ops).toStrictEqual([
      ['update', [{ contact_phone_or_line: '089-111-2233' }]],
      ['eq', ['id', 'u1']],
    ]);
    expect(calls[3].ops).toStrictEqual([
      [
        'update',
        [
          {
            verification_link: 'https://instagram.com/ariclay',
            verification_note: 'Open weekends',
            verification_status: 'pending',
          },
        ],
      ],
      ['eq', ['id', 's1']],
      ['eq', ['owner_id', 'u1']],
      ['select', [STUDIO_SELECT]],
      ['single', []],
    ]);
    expect(calls[4].ops).toStrictEqual([['args', [{ p_studio_ids: ['s1'] }]]]);
    expect(send).toHaveBeenCalledTimes(1);
    const message = (send.mock.calls[0] as unknown[])[0] as {
      to: string;
      subject: string;
      text: string;
    };
    expect(message.to).toBe('admin@x.co');
    expect(message.subject).toBe(
      '[Goooodstuff] New Host Verification application: Ari Clay',
    );
    expect(message.text).toContain('Host: Ploy (p@x.co)');
  });

  it('flags a resubmission and falls back to the session email', async () => {
    const send = vi.fn(async (): Promise<EmailSendResult> => ({
      id: 'e1',
      provider: 'mock',
      acceptedAt: 'now',
    }));
    const { client } = recordingClient(
      responder({
        studio: ok({ ...STUDIO, verification_status: 'rejected' }),
        profile: ok(null),
      }),
    );
    await submitStudioVerification(
      'u1',
      { ...INPUT, contact: '' },
      { client, emailTransport: { send }, adminEmail: 'a@x.co' },
    );
    const message = (send.mock.calls[0] as unknown[])[0] as {
      subject: string;
      text: string;
    };
    expect(message.subject).toContain('Updated Host Verification application');
    expect(message.text).toContain('Host: Host (u@x.co)');
  });

  it('skips the contact update when there is no contact', async () => {
    const { client, calls } = recordingClient(responder());
    await submitStudioVerification(
      'u1',
      { ...INPUT, contact: '' },
      { client, emailTransport: undefined },
    );
    expect(sequence(calls)).not.toContain('from:profiles:update.eq');
  });

  it('reports transport failures, skipped messages and the Worker outcomes', async () => {
    const throwing = recordingClient(responder());
    expect(
      (
        await submitStudioVerification('u1', INPUT, {
          client: throwing.client,
          emailTransport: {
            send: async () => {
              throw new Error('smtp down');
            },
          },
          adminEmail: 'a@x.co',
        })
      ).notification,
    ).toEqual({ sent: false, mode: 'skipped', error: 'smtp down' });

    const noRecipient = recordingClient(responder());
    expect(
      (
        await submitStudioVerification('u1', INPUT, {
          client: noRecipient.client,
          emailTransport: { send: vi.fn() },
          adminEmail: ' ',
        })
      ).notification.mode,
    ).toBe('skipped');

    notifyPost.mockResolvedValueOnce({ sent: true });
    const sent = recordingClient(responder());
    const res = await submitStudioVerification('u1', INPUT, {
      client: sent.client,
    });
    expect(res.notification).toEqual({ sent: true, mode: 'worker' });
    expect(notifyPost).toHaveBeenCalledWith({
      json: { event: 'host_applied', studioId: 's1', isResubmission: false },
    });

    notifyPost.mockResolvedValueOnce({ sent: false, mode: 'dry-run' });
    expect(
      (await submitStudioVerification('u1', INPUT, { client: sent.client }))
        .notification,
    ).toEqual({ sent: false, mode: 'dry-run' });
    notifyPost.mockResolvedValueOnce({ sent: false, mode: 'other' });
    expect(
      (await submitStudioVerification('u1', INPUT, { client: sent.client }))
        .notification,
    ).toEqual(skipped);
    notifyPost.mockRejectedValueOnce(new Error('api down'));
    expect(
      (await submitStudioVerification('u1', INPUT, { client: sent.client }))
        .notification,
    ).toEqual({ sent: false, mode: 'dry-run', error: 'api down' });
    notifyPost.mockRejectedValueOnce('nope');
    expect(
      (await submitStudioVerification('u1', INPUT, { client: sent.client }))
        .notification,
    ).toEqual({
      sent: false,
      mode: 'dry-run',
      error: 'Notification API unavailable',
    });
  });

  it('returns each early error with a skipped notification', async () => {
    const run = async (o: Parameters<typeof responder>[0], user = 'u1') => {
      const r = recordingClient(responder(o), user === 'u1' ? 'u1' : null);
      const res = await submitStudioVerification('u1', INPUT, {
        client: r.client,
        emailTransport: { send: vi.fn() },
      });
      return { res, seq: sequence(r.calls) };
    };
    const err = (error: string) => ({
      studio: null,
      notification: skipped,
      error,
    });

    expect(
      (await submitStudioVerification('u1', { ...INPUT, verificationLink: '' }))
        .studio,
    ).toBeNull();
    expect((await run({}, 'none')).res).toEqual(
      err('Please sign in to submit your Studio for verification.'),
    );
    expect((await run({ studio: fail('read') })).res).toEqual(err('read'));
    expect((await run({ studio: ok(null) })).res).toEqual(
      err('Please set up your Studio before submitting for verification.'),
    );
    const pending = await run({
      studio: ok({ ...STUDIO, verification_status: 'pending' }),
    });
    expect(pending.res.studio).toBeNull();
    expect(pending.res.error).toMatch(/pending/i);
    expect(pending.seq).toHaveLength(2);
    const contact = await run({ profileUpdate: fail('contact failed') });
    expect(contact.res).toEqual(err('contact failed'));
    expect(contact.seq).toHaveLength(3);
    expect((await run({ studioUpdate: fail('update failed') })).res).toEqual(
      err('update failed'),
    );
    expect((await run({ studioUpdate: ok(null) })).res).toEqual(
      err('Could not submit verification request.'),
    );
  });

  it('keeps the private-fields error but still returns the notification', async () => {
    const { client } = recordingClient(responder({ rpc: fail('rpc failed') }));
    const res = await submitStudioVerification('u1', INPUT, {
      client,
      emailTransport: {
        send: vi.fn(
          async () =>
            ({ id: 'e', provider: 'mock', acceptedAt: 'n' }) as EmailSendResult,
        ),
      },
      adminEmail: 'a@x.co',
    });
    expect(res.error).toBe('rpc failed');
    expect(res.studio?.verification_documents).toEqual([]);
    expect(res.notification).toEqual({ sent: true, mode: 'mock' });
  });
});
