import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  createListingWithSessions,
  updateListingWithSessions,
  type HostListingInput,
} from '../../src/services/hostListingsService';
import {
  fail,
  ok,
  recordingClient,
  type Outcome,
  type RecordedCall,
} from './fakes/recordingClient';

const STUDIO = { id: 's1', owner_id: 'u1', name: 'Studio' };
const LISTING_ROW = {
  id: 'l1',
  studio_id: 's1',
  slug: 'pottery',
  title: 'Pottery',
  neighborhood: 'Ari',
};

const INPUT: HostListingInput = {
  ownerId: 'u1',
  title: ' Pottery ',
  category: 'Craft',
  neighborhood: ' Ari ',
  meetingPoint: ' Gate ',
  price: 500,
  durationHours: 2,
  maxGroupSize: 6,
  cancellationPolicy: 'free_24h',
  images: [{ url: ' https://img.test/a.jpg ', alt: '' }],
  about: { intro: ' Hi ', steps: [], included: [], goodToKnow: [] },
  status: 'draft',
  sessions: [
    {
      startsAt: '2026-12-20T03:00:00.000Z',
      endsAt: '2026-12-20T05:00:00.000Z',
      capacity: 6,
    },
  ],
};

const STUDIO_SELECT =
  'id, owner_id, name, slug, bio, photo_url, primary_neighborhood, teaching_categories, custom_categories, social_links, hosts, verification_status, verified_at, default_meeting_point, default_meeting_note, default_google_maps_url, created_at, updated_at';
const STUDIO_LOOKUP = [
  ['select', [STUDIO_SELECT]],
  ['eq', ['owner_id', 'u1']],
  ['maybeSingle', []],
];
const LISTING_FETCH = [
  ['select', [expect.any(String)]],
  ['eq', ['id', 'l1']],
  ['neq', ['status', 'deleted']],
  ['maybeSingle', []],
];

const ops = (c: RecordedCall) => c.ops.map(([name]) => name).join('.');
const sequence = (calls: RecordedCall[]) =>
  calls.map((c) => `${c.target}:${ops(c)}`);

beforeEach(() => {
  vi.spyOn(globalThis.crypto, 'getRandomValues').mockImplementation(((
    arr: Uint8Array,
  ) => {
    arr.fill(0xab);
    return arr;
  }) as never);
});
afterEach(() => vi.restoreAllMocks());

function createResponder(
  overrides: {
    studio?: Outcome;
    listingInserts?: Outcome[];
    sessionsInsert?: Outcome;
    fetched?: Outcome;
  } = {},
) {
  const inserts = [...(overrides.listingInserts ?? [ok({ id: 'l1' })])];
  return (call: RecordedCall): Outcome | undefined => {
    const first = call.ops[0]?.[0];
    if (call.target === 'rpc:get_host_payment_details') return ok([]);
    if (call.target === 'from:studios') return overrides.studio ?? ok(STUDIO);
    if (call.target === 'from:listings' && first === 'insert') {
      return inserts.shift();
    }
    if (call.target === 'from:listings' && first === 'select') {
      return overrides.fetched ?? ok(LISTING_ROW);
    }
    if (call.target === 'from:sessions') return overrides.sessionsInsert;
    return undefined;
  };
}

describe('createListingWithSessions', () => {
  it('inserts the listing and sessions, then fetches the listing', async () => {
    const { client, calls } = recordingClient(createResponder());
    const res = await createListingWithSessions(INPUT, { client });
    expect(res.error).toBeNull();
    expect(res.listing).toMatchObject({ id: 'l1', isHostCreated: true });
    expect(sequence(calls)).toEqual([
      'from:studios:select.eq.maybeSingle',
      'from:listings:insert.select.single',
      'from:sessions:insert',
      'from:listings:select.eq.neq.maybeSingle',
      'rpc:get_host_payment_details:args',
    ]);
    expect(calls[0].ops).toStrictEqual(STUDIO_LOOKUP);
    expect(calls[1].ops[0][1]).toMatchSnapshot();
    expect(calls[1].ops.slice(1)).toStrictEqual([
      ['select', ['id']],
      ['single', []],
    ]);
    expect(calls[2].ops).toStrictEqual([
      [
        'insert',
        [
          [
            {
              listing_id: 'l1',
              starts_at: '2026-12-20T03:00:00.000Z',
              ends_at: '2026-12-20T05:00:00.000Z',
              capacity: 6,
              status: 'open',
            },
          ],
        ],
      ],
    ]);
    expect(calls[3].ops).toStrictEqual(LISTING_FETCH);
  });

  it('skips the sessions insert when there are no sessions', async () => {
    const { client, calls } = recordingClient(createResponder());
    const res = await createListingWithSessions(
      { ...INPUT, sessions: undefined },
      { client },
    );
    expect(res.error).toBeNull();
    expect(sequence(calls)).toEqual([
      'from:studios:select.eq.maybeSingle',
      'from:listings:insert.select.single',
      'from:listings:select.eq.neq.maybeSingle',
      'rpc:get_host_payment_details:args',
    ]);
  });

  it('uses the trimmed input slug, or a slug from the title', async () => {
    const withSlug = recordingClient(createResponder());
    await createListingWithSessions(
      { ...INPUT, slug: ' my-slug ', sessions: undefined },
      { client: withSlug.client },
    );
    expect(withSlug.calls[1].ops[0][1]).toMatchObject([{ slug: 'my-slug' }]);
    const fromTitle = recordingClient(createResponder());
    await createListingWithSessions(
      { ...INPUT, title: ' Hello, World! ', sessions: undefined },
      { client: fromTitle.client },
    );
    expect(fromTitle.calls[1].ops[0][1]).toMatchObject([
      { slug: 'hello-world' },
    ]);
    const blank = recordingClient(createResponder());
    await createListingWithSessions(
      { ...INPUT, title: '!!!', sessions: undefined },
      { client: blank.client },
    );
    expect(blank.calls[1].ops[0][1]).toMatchObject([
      { slug: 'listing-ababab' },
    ]);
  });

  it('returns early for sign-in, studio and upload failures', async () => {
    const signedOut = recordingClient(createResponder(), null);
    expect(
      await createListingWithSessions(INPUT, { client: signedOut.client }),
    ).toEqual({ listing: null, error: 'Please sign in to create a listing.' });
    expect(signedOut.calls).toEqual([]);

    const studioError = recordingClient(
      createResponder({ studio: fail('studio down') }),
    );
    expect(
      await createListingWithSessions(INPUT, { client: studioError.client }),
    ).toEqual({ listing: null, error: 'studio down' });
    expect(studioError.calls).toHaveLength(1);

    const noStudio = recordingClient(createResponder({ studio: ok(null) }));
    expect(
      await createListingWithSessions(INPUT, { client: noStudio.client }),
    ).toEqual({
      listing: null,
      error:
        'Complete Host onboarding to create your Studio before adding listings.',
    });

    const badImage = recordingClient(createResponder());
    expect(
      await createListingWithSessions(
        { ...INPUT, images: [{ url: 'data:bad', alt: '' }] },
        { client: badImage.client },
      ),
    ).toEqual({ listing: null, error: 'Invalid image data URL.' });
    expect(badImage.calls).toHaveLength(1);

    const badQr = recordingClient(createResponder());
    expect(
      await createListingWithSessions(
        { ...INPUT, promptPayQr: { qrImageUrl: 'data:bad' } },
        { client: badQr.client },
      ),
    ).toEqual({ listing: null, error: 'Invalid image data URL.' });
  });

  it('retries a slug collision with a random suffix, up to four attempts', async () => {
    const collision = fail('duplicate key value violates slug', '23505');
    const retried = recordingClient(
      createResponder({ listingInserts: [collision, ok({ id: 'l1' })] }),
    );
    const res = await createListingWithSessions(
      { ...INPUT, sessions: undefined },
      { client: retried.client },
    );
    expect(res.error).toBeNull();
    const slugs = retried.calls
      .filter(
        (c) => c.target === 'from:listings' && ops(c).startsWith('insert'),
      )
      .map((c) => (c.ops[0][1][0] as { slug: string }).slug);
    expect(slugs).toEqual(['pottery', 'pottery-abab']);

    const exhausted = recordingClient(
      createResponder({
        listingInserts: [collision, collision, collision, collision],
      }),
    );
    expect(
      await createListingWithSessions(INPUT, { client: exhausted.client }),
    ).toEqual({ listing: null, error: 'duplicate key value violates slug' });
    expect(
      exhausted.calls.filter((c) => ops(c).startsWith('insert')),
    ).toHaveLength(4);
  });

  it('formats a non-slug insert error and stops', async () => {
    const { client, calls } = recordingClient(
      createResponder({
        listingInserts: [fail('new row violates row-level security')],
      }),
    );
    expect(await createListingWithSessions(INPUT, { client })).toEqual({
      listing: null,
      error:
        'Permission denied. Make sure you are signed in as the Studio owner.',
    });
    expect(calls).toHaveLength(2);
  });

  it('formats the empty message when the insert returns no id and no error', async () => {
    const { client } = recordingClient(
      createResponder({ listingInserts: [ok(null)] }),
    );
    expect(await createListingWithSessions(INPUT, { client })).toEqual({
      listing: null,
      error: 'Something went wrong while saving your listing.',
    });
  });

  it('deletes the listing when the sessions insert fails', async () => {
    const { client, calls } = recordingClient(
      createResponder({
        sessionsInsert: fail('chk_sessions_booked_le_capacity'),
      }),
    );
    expect(await createListingWithSessions(INPUT, { client })).toEqual({
      listing: null,
      error: 'Cannot lower session capacity below already-booked seats.',
    });
    expect(sequence(calls)).toEqual([
      'from:studios:select.eq.maybeSingle',
      'from:listings:insert.select.single',
      'from:sessions:insert',
      'from:listings:delete.eq',
    ]);
    expect(calls[3].ops).toStrictEqual([
      ['delete', []],
      ['eq', ['id', 'l1']],
    ]);
  });

  it('reports a fetch failure after the insert', async () => {
    const { client } = recordingClient(createResponder({ fetched: ok(null) }));
    expect(await createListingWithSessions(INPUT, { client })).toEqual({
      listing: null,
      error: 'Listing not found.',
    });
  });
});

const existingSession = (over: Record<string, unknown> = {}) => ({
  id: 'ss1',
  listing_id: 'l1',
  starts_at: '2026-12-20T03:00:00.000Z',
  ends_at: '2026-12-20T05:00:00.000Z',
  capacity: 6,
  booked_seats: 0,
  status: 'open',
  ...over,
});

function updateResponder(
  o: {
    existing?: Outcome;
    update?: Outcome;
    rpc?: Outcome;
    sessions?: Outcome[];
    remove?: Outcome[];
  } = {},
) {
  const sessionWrites = [...(o.sessions ?? [])];
  const removals = [...(o.remove ?? [])];
  return (call: RecordedCall): Outcome | undefined => {
    const first = call.ops[0]?.[0];
    if (call.target === 'rpc:get_host_payment_details') return ok([]);
    if (call.target === 'from:sessions' && first === 'select') {
      return o.existing ?? ok([]);
    }
    if (call.target === 'from:listings' && first === 'update') {
      return o.update ?? ok({ id: 'l1' });
    }
    if (call.target === 'from:listings' && first === 'select') {
      return ok(LISTING_ROW);
    }
    if (call.target === 'rpc:host_update_session') return o.rpc;
    if (call.target === 'rpc:host_remove_session') return removals.shift();
    if (call.target === 'from:sessions') return sessionWrites.shift();
    return undefined;
  };
}

describe('updateListingWithSessions', () => {
  // Before the fixture Sessions, so they are upcoming
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date('2026-12-01T00:00:00.000Z'));
  });
  afterEach(() => vi.useRealTimers());

  it('requires a listing id', async () => {
    const { client, calls } = recordingClient(updateResponder());
    expect(await updateListingWithSessions(' ', INPUT, { client })).toEqual({
      listing: null,
      error: 'Listing ID is required.',
    });
    expect(calls).toEqual([]);
  });

  it('updates, inserts and deletes sessions in order', async () => {
    const existing = [
      existingSession(),
      existingSession({
        id: 'ss2',
        starts_at: '2026-12-21T03:00:00.000Z',
        ends_at: '2026-12-21T05:00:00.000Z',
      }),
      existingSession({ id: 'ss3', status: 'cancelled', booked_seats: 3 }),
    ];
    const { client, calls } = recordingClient(
      updateResponder({ existing: ok(existing) }),
    );
    const res = await updateListingWithSessions(
      'l1',
      {
        ...INPUT,
        sessions: [
          { ...INPUT.sessions![0], capacity: 4 },
          {
            startsAt: '2026-12-22T03:00:00.000Z',
            endsAt: '2026-12-22T05:00:00.000Z',
            capacity: 5,
          },
        ],
      },
      { client },
    );
    expect(res.error).toBeNull();
    expect(res.listing?.id).toBe('l1');
    expect(sequence(calls)).toEqual([
      'from:sessions:select.eq',
      'from:listings:update.eq.select.maybeSingle',
      'rpc:host_update_session:args',
      'from:sessions:insert',
      'rpc:host_remove_session:args',
      'from:listings:select.eq.neq.maybeSingle',
      'rpc:get_host_payment_details:args',
    ]);
    expect(calls[0].ops).toStrictEqual([
      ['select', ['*']],
      ['eq', ['listing_id', 'l1']],
    ]);
    expect(calls[1].ops[0][0]).toBe('update');
    expect(calls[1].ops[0][1]).toMatchSnapshot();
    expect(calls[1].ops.slice(1)).toStrictEqual([
      ['eq', ['id', 'l1']],
      ['select', ['id']],
      ['maybeSingle', []],
    ]);
    expect(calls[2].ops[0][1]).toEqual([
      {
        p_session_id: 'ss1',
        p_capacity: 4,
        p_starts_at: '2026-12-20T03:00:00.000Z',
        p_ends_at: '2026-12-20T05:00:00.000Z',
      },
    ]);
    expect(calls[3].ops).toStrictEqual([
      [
        'insert',
        [
          [
            {
              id: expect.stringMatching(/^[0-9a-f-]{36}$/),
              listing_id: 'l1',
              starts_at: '2026-12-22T03:00:00.000Z',
              ends_at: '2026-12-22T05:00:00.000Z',
              capacity: 5,
              status: 'open',
            },
          ],
        ],
      ],
    ]);
    expect(calls[4].ops[0][1]).toEqual([{ p_session_id: 'ss2' }]);
    expect(calls[5].ops).toStrictEqual(LISTING_FETCH);
  });

  it('matches by id first, then by Bangkok date and time', async () => {
    const { client, calls } = recordingClient(
      updateResponder({
        existing: ok([
          existingSession(),
          existingSession({
            id: 'ss2',
            starts_at: '2026-12-21T03:00:00.000Z',
            ends_at: '2026-12-21T05:00:00.000Z',
          }),
        ]),
      }),
    );
    await updateListingWithSessions(
      'l1',
      {
        ...INPUT,
        sessions: [
          { ...INPUT.sessions![0], id: 'ss2' },
          {
            startsAt: '2026-12-20T03:00:00.000Z',
            endsAt: '2026-12-20T05:00:00.000Z',
            capacity: 6,
          },
        ],
      },
      { client },
    );
    const rpcs = calls
      .filter((c) => c.target === 'rpc:host_update_session')
      .map((c) => (c.ops[0][1][0] as { p_session_id: string }).p_session_id);
    expect(rpcs).toEqual(['ss2', 'ss1']);
  });

  describe('Session status on Save Changes', () => {
    const saveForm = async (
      existing: Record<string, unknown>,
      over: Partial<HostListingInput> = {},
      times: Record<string, string[]> = { '2026-12-20': ['10:00'] },
    ) => {
      const { client, calls } = recordingClient(
        updateResponder({ existing: ok([existingSession(existing)]) }),
      );
      const res = await updateListingWithSessions(
        'l1',
        { ...INPUT, sessions: undefined, slots: times, ...over },
        { client },
      );
      expect(res.error).toBeNull();
      return {
        updates: calls
          .filter((c) => c.target === 'rpc:host_update_session')
          .map((c) => c.ops[0][1][0]),
        inserted: calls
          .filter((c) => c.target === 'from:sessions')
          .flatMap((c) => c.ops.filter(([name]) => name === 'insert'))
          .flatMap(([, args]) => args[0] as { status: string }[]),
      };
    };

    it.each([
      ['a Full Session with Seats left', { status: 'full', booked_seats: 2 }],
      ['a sold-out Session', { status: 'full', booked_seats: 6 }],
      ['an Open Session', { booked_seats: 4 }],
    ])('sends no status for %s', async (_, existing) => {
      const { updates } = await saveForm(existing, { maxGroupSize: 10 });
      expect(updates).toHaveLength(1);
      expect(updates[0]).not.toHaveProperty('p_status');
    });

    it('sends no status for a Cancelled Session', async () => {
      const { updates } = await saveForm(
        { status: 'cancelled' },
        { sessions: [{ ...INPUT.sessions![0], id: 'ss1' }] },
      );
      expect(updates).toHaveLength(1);
      expect(updates[0]).not.toHaveProperty('p_status');
    });

    it('creates a new Session Open', async () => {
      const { inserted } = await saveForm(
        { status: 'full', booked_seats: 2 },
        {},
        { '2026-12-20': ['10:00'], '2026-12-22': ['10:00'] },
      );
      expect(inserted).toMatchObject([{ status: 'open' }]);
    });
  });

  it('rejects lowering capacity below booked seats before any write', async () => {
    const { client, calls } = recordingClient(
      updateResponder({ existing: ok([existingSession({ booked_seats: 5 })]) }),
    );
    const res = await updateListingWithSessions(
      'l1',
      { ...INPUT, sessions: [{ ...INPUT.sessions![0], capacity: 3 }] },
      { client },
    );
    expect(res).toEqual({
      listing: null,
      error:
        'Cannot lower capacity to 3 for Sun 20 Dec 2026 at 10:00 because 5 guest seat(s) are already booked.',
    });
    expect(calls).toHaveLength(1);
  });

  describe('Session times on Save Changes', () => {
    const save = async (
      existing: Record<string, unknown>,
      over: Partial<HostListingInput> = {},
      rpcErrors: string[] = [],
    ) => {
      const errors = [...rpcErrors];
      const base = updateResponder({
        existing: ok([existingSession(existing)]),
      });
      const { client, calls } = recordingClient((call) => {
        if (call.target !== 'rpc:host_update_session') return base(call);
        const error = errors.shift();
        return error ? fail(error) : undefined;
      });
      const res = await updateListingWithSessions(
        'l1',
        {
          ...INPUT,
          sessions: undefined,
          slots: { '2026-12-20': ['10:00'] },
          durationHours: 3,
          maxGroupSize: 9,
          ...over,
        },
        { client },
      );
      return {
        res,
        updates: calls
          .filter((c) => c.target === 'rpc:host_update_session')
          .map((c) => c.ops[0][1][0]),
      };
    };
    const capacityOnly = { p_session_id: 'ss1', p_capacity: 9 };
    const withNewTimes = {
      ...capacityOnly,
      p_starts_at: '2026-12-20T03:00:00.000Z',
      p_ends_at: '2026-12-20T06:00:00.000Z',
    };

    it('keeps the times of a booked Session and writes its Capacity', async () => {
      const { res, updates } = await save({ booked_seats: 2 });
      expect(res.error).toBeNull();
      expect(updates).toEqual([capacityOnly]);
    });

    it('writes the new end time of a Session with no booked Seats', async () => {
      const { res, updates } = await save({});
      expect(res.error).toBeNull();
      expect(updates).toEqual([withNewTimes]);
    });

    it('keeps the times of a Session whose new end time would be in the past', async () => {
      vi.setSystemTime(new Date('2026-12-20T06:00:00.000Z'));
      const { res, updates } = await save({});
      expect(res.error).toBeNull();
      expect(updates).toEqual([capacityOnly]);
    });

    it('keeps the times of a Cancelled Session', async () => {
      const { updates } = await save(
        { status: 'cancelled' },
        { sessions: [{ ...INPUT.sessions![0], id: 'ss1', capacity: 9 }] },
      );
      expect(updates).toEqual([capacityOnly]);
    });

    it.each([
      'Cannot change the time of a Cancelled Session',
      'Cannot change the time of a Session with booked seats',
      'A Session cannot be moved to end in the past',
      // The database compares microseconds, so an old short Session can look unchanged here
      'A Session must last at least 30 minutes',
    ])('writes only the Capacity after "%s"', async (message) => {
      const { res, updates } = await save({}, {}, [message]);
      expect(res.error).toBeNull();
      expect(updates).toEqual([withNewTimes, capacityOnly]);
    });

    it('stops on any other error, also on the second try', async () => {
      const other = await save({}, {}, ['Session not found']);
      expect(other.res.error).toBe('Session not found');
      expect(other.updates).toHaveLength(1);

      const again = await save({}, {}, [
        'Cannot change the time of a Session with booked seats',
        'Cannot reduce session capacity to 9 because 10 seat(s) are already booked',
      ]);
      expect(again.res.listingSaved).toBe(true);
      expect(again.res.error).toMatch(/already booked/);
      expect(again.updates).toHaveLength(2);
    });
  });

  it('rejects removing a booked session before any write', async () => {
    const { client, calls } = recordingClient(
      updateResponder({ existing: ok([existingSession({ booked_seats: 2 })]) }),
    );
    const res = await updateListingWithSessions(
      'l1',
      { ...INPUT, sessions: undefined },
      { client },
    );
    expect(res).toEqual({
      listing: null,
      error:
        'Cannot remove the session on Sun 20 Dec 2026 at 10:00 because 2 guest seat(s) are already booked.',
    });
    expect(calls).toHaveLength(1);
  });

  it('returns the error for each failing step and stops there', async () => {
    const row = ok([
      existingSession(),
      existingSession({ id: 'ss9', starts_at: '2026-12-25T03:00:00.000Z' }),
    ]);
    const input = {
      ...INPUT,
      sessions: [
        { ...INPUT.sessions![0], capacity: 5 },
        {
          startsAt: '2026-12-22T03:00:00.000Z',
          endsAt: '2026-12-22T05:00:00.000Z',
          capacity: 5,
        },
      ],
    };
    const run = async (o: Parameters<typeof updateResponder>[0]) => {
      const r = recordingClient(updateResponder({ existing: row, ...o }));
      const res = await updateListingWithSessions('l1', input, {
        client: r.client,
      });
      return { res, seq: sequence(r.calls) };
    };

    expect((await run({ existing: fail('read failed') })).res).toEqual({
      listing: null,
      error: 'read failed',
    });
    expect((await run({ update: fail('row-level security') })).res.error).toBe(
      'Permission denied. Make sure you are signed in as the Studio owner.',
    );
    expect((await run({ update: ok(null) })).res.listingSaved).toBeUndefined();
    expect((await run({ update: ok(null) })).res).toEqual({
      listing: null,
      error: 'Listing not found or you do not have permission to edit it.',
    });
    const rpc = await run({ rpc: fail('reduce session capacity') });
    expect(rpc.res.listingSaved).toBe(true);
    expect(rpc.res.error).toBe(
      'Cannot lower session capacity below already-booked seats.',
    );
    expect(rpc.seq).toEqual([
      'from:sessions:select.eq',
      'from:listings:update.eq.select.maybeSingle',
      'rpc:host_update_session:args',
    ]);
    const insert = await run({ sessions: [fail('ins failed')] });
    expect(insert.res.error).toBe('ins failed');
    expect(insert.seq.at(-1)).toBe('from:sessions:insert');
    const removed = await run({
      remove: [fail('Cannot remove a Session with a live Booking')],
    });
    expect(removed.res.listingSaved).toBe(true);
    expect(removed.res.insertedSessions).toHaveLength(1);
    expect(removed.res.error).toBe(
      'Cannot remove the session on Fri 25 Dec 2026 at 10:00 because it has a live booking. Your other changes are saved. Add the session back before you save again.',
    );
    expect(removed.seq.at(-1)).toBe('rpc:host_remove_session:args');
  });

  const LIVE_REFUSAL = 'Cannot remove a Session with a live Booking';
  const three = [
    existingSession(),
    existingSession({ id: 'ss2', starts_at: '2026-12-21T03:00:00.000Z' }),
    existingSession({ id: 'ss3', starts_at: '2026-12-22T03:00:00.000Z' }),
  ];

  it.each([
    ['two live Bookings', [fail(LIVE_REFUSAL), fail(LIVE_REFUSAL)]],
    ['two lost requests', [fail('Failed to fetch'), fail('Failed to fetch')]],
    ['one of each', [fail(LIVE_REFUSAL), fail('Failed to fetch')]],
  ])('counts every Session not removed: %s', async (_, remove) => {
    const { client } = recordingClient(
      updateResponder({ existing: ok(three), remove }),
    );
    const res = await updateListingWithSessions('l1', INPUT, { client });
    expect(res.error).toBe(
      'Could not remove 2 sessions. Open the workshop again to check your dates.',
    );
  });

  it.each([['Failed to fetch'], [LIVE_REFUSAL]])(
    'promises no retry for a past date on a first publish: %s',
    async (message) => {
      const past = existingSession({
        id: 'gone',
        starts_at: '2026-11-20T03:00:00.000Z',
        ends_at: '2026-11-20T05:00:00.000Z',
      });
      const base = updateResponder({
        existing: ok([existingSession(), past]),
        remove: [fail(message)],
      });
      const { client } = recordingClient((call) =>
        call.target === 'from:listings' &&
        call.ops[0]?.[1]?.[0] === 'id, status'
          ? ok({ id: 'l1', status: 'paused' })
          : base(call),
      );
      const res = await updateListingWithSessions(
        'l1',
        { ...INPUT, status: 'published' },
        { client },
      );
      expect(res.error).toBe(
        'Could not remove the session on Fri 20 Nov 2026 at 10:00. Saving again will not remove it, so the date stays. Your other changes are saved.',
      );
    },
  );

  it('removes the other Sessions after one fails, and shows no database text', async () => {
    const existing = [
      existingSession(),
      existingSession({ id: 'ss2', starts_at: '2026-12-21T03:00:00.000Z' }),
      existingSession({ id: 'ss3', starts_at: '2026-12-22T03:00:00.000Z' }),
    ];
    const { client, calls } = recordingClient(
      updateResponder({
        existing: ok(existing),
        remove: [fail('canceling statement due to lock timeout'), ok()],
      }),
    );
    const res = await updateListingWithSessions('l1', INPUT, { client });
    expect(res.error).toBe(
      'Could not remove the session on Mon 21 Dec 2026 at 10:00. Your other changes are saved. Save again to try again.',
    );
    expect(
      calls
        .filter((c) => c.target === 'rpc:host_remove_session')
        .map((c) => c.ops[0][1]),
    ).toEqual([[{ p_session_id: 'ss2' }], [{ p_session_id: 'ss3' }]]);
  });

  it('uploads fail before the listing update', async () => {
    const { client, calls } = recordingClient(updateResponder());
    expect(
      await updateListingWithSessions(
        'l1',
        { ...INPUT, images: [{ url: 'data:bad', alt: '' }] },
        { client },
      ),
    ).toEqual({ listing: null, error: 'Invalid image data URL.' });
    expect(calls).toHaveLength(1);
  });
});

describe('updateListingWithSessions with only past Sessions', () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date('2026-12-22T00:00:00.000Z'));
  });
  afterEach(() => vi.useRealTimers());

  const past = [
    existingSession({ booked_seats: 5 }),
    existingSession({ id: 'ss2', starts_at: '2026-12-21T03:00:00.000Z' }),
    existingSession({ id: 'ss3', status: 'cancelled' }),
  ];
  // Shorter, and below the booked Seats of ss1; ss2 is gone from the form
  const input: HostListingInput = {
    ...INPUT,
    status: 'published',
    sessions: undefined,
    slots: { '2026-12-20': ['10:00'] },
    durationHours: 1,
    maxGroupSize: 3,
  };
  const save = async (
    status: Outcome,
    over: Partial<HostListingInput> = {},
    existing = past,
  ) => {
    const base = updateResponder({ existing: ok(existing) });
    const { client, calls } = recordingClient((call) =>
      call.target === 'from:listings' && call.ops[0]?.[1]?.[0] === 'id, status'
        ? status
        : base(call),
    );
    const res = await updateListingWithSessions(
      'l1',
      { ...input, ...over },
      { client },
    );
    return { res, seq: sequence(calls), calls };
  };
  const published = ok({ id: 'l1', status: 'published' });

  it('writes the Listing and leaves the Sessions of a Published Listing', async () => {
    const { res, seq } = await save(published);
    expect(res.error).toBeNull();
    expect(seq).toEqual([
      'from:sessions:select.eq',
      'from:listings:select.eq.maybeSingle',
      'from:listings:update.eq.select.maybeSingle',
      'from:listings:select.eq.neq.maybeSingle',
      'rpc:get_host_payment_details:args',
    ]);
  });

  it('still inserts a new date, and leaves the past Sessions', async () => {
    const { res, seq, calls } = await save(published, {
      slots: { '2026-12-30': ['10:00'] },
    });
    expect(res.error).toBeNull();
    expect(seq).toContain('from:sessions:insert');
    expect(seq).not.toContain('rpc:host_remove_session:args');
    expect(calls.some((c) => c.target === 'rpc:host_update_session')).toBe(
      false,
    );
  });

  it('keeps the old rules when a Draft is published', async () => {
    const { res } = await save(ok({ id: 'l1', status: 'paused' }));
    expect(res.error).toMatch(/Cannot lower capacity/);
  });

  it('saves when the last Session started after the form opened', async () => {
    vi.setSystemTime(new Date('2026-12-21T03:00:00.001Z'));
    const { res } = await save(published, {
      slots: { '2026-12-21': ['10:00'] },
    });
    expect(res.error).toBeNull();
  });

  it('judges the database and the form at one moment', async () => {
    const start = Date.parse('2026-12-25T03:00:00.000Z');
    let clock = start - 5;
    const RealDate = Date;
    // Every reading of the clock is later than the one before, across the start
    vi.stubGlobal(
      'Date',
      class extends RealDate {
        constructor(...args: [] | [string | number]) {
          if (args.length === 0) super((clock += 10) - 10);
          else super(args[0]!);
        }
      },
    );
    const { res } = await save(
      published,
      { slots: { '2026-12-25': ['10:00'] }, maxGroupSize: 6 },
      [existingSession({ starts_at: '2026-12-25T03:00:00.000Z' })],
    );
    vi.unstubAllGlobals();
    expect(res.error).toBeNull();
  });

  it('stops before any write when the status read fails', async () => {
    const { res, seq } = await save(fail('read failed'));
    expect(res).toEqual({ listing: null, error: 'read failed' });
    expect(seq).toHaveLength(2);
  });
});

describe('updateListingWithSessions on a Published Listing', () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date('2026-12-22T04:00:00.000Z'));
  });
  afterEach(() => vi.useRealTimers());

  const row = (id: string, startsAt: string, over = {}) =>
    existingSession({ id, starts_at: startsAt, ...over });
  // 10:00 Bangkok: yesterday, one hour ago (still running) and next week
  const past = row('past', '2026-12-21T03:00:00.000Z', { booked_seats: 5 });
  const running = row('running', '2026-12-22T03:00:00.000Z', {
    booked_seats: 4,
  });
  const upcoming = row('upcoming', '2026-12-29T03:00:00.000Z');
  const other = row('other', '2026-12-30T03:00:00.000Z');
  const rows = [past, running, upcoming];
  const loadedOf = (...items: { id: string; starts_at: string }[]) =>
    items.map((s) => ({ id: s.id, startsAt: s.starts_at }));
  const slots = (...dates: string[]) =>
    Object.fromEntries(dates.map((d) => [d, ['10:00']]));
  const ALL = slots('2026-12-21', '2026-12-22', '2026-12-29');

  const save = async (
    existing: ReturnType<typeof existingSession>[],
    over: Partial<HostListingInput>,
  ) => {
    const base = updateResponder({ existing: ok(existing) });
    const { client, calls } = recordingClient((call) =>
      call.target === 'from:listings' && call.ops[0]?.[1]?.[0] === 'id, status'
        ? ok({ id: 'l1', status: 'published' })
        : base(call),
    );
    const res = await updateListingWithSessions(
      'l1',
      {
        ...INPUT,
        status: 'published',
        sessions: undefined,
        slots: ALL,
        loadedSessions: loadedOf(...rows),
        ...over,
      },
      { client },
    );
    const writes = (op: string) =>
      calls
        .filter((c) => c.target === 'from:sessions')
        .flatMap((c) => c.ops.filter(([name]) => name === op))
        .map(([, args]) => args);
    return {
      res,
      updated: calls
        .filter((c) => c.target === 'rpc:host_update_session')
        .map((c) => c.ops[0][1][0] as Record<string, unknown>),
      inserted: writes('insert').flatMap(
        (args) => args[0] as { starts_at: string }[],
      ),
      deleted: calls
        .filter((c) => c.target === 'rpc:host_remove_session')
        .map((c) => (c.ops[0][1][0] as { p_session_id: string }).p_session_id),
      calls,
    };
  };

  it('writes only the upcoming Session for a new duration and Capacity', async () => {
    const { res, updated, inserted, deleted } = await save(rows, {
      durationHours: 1,
      maxGroupSize: 3,
    });
    expect(res.error).toBeNull();
    expect(updated).toEqual([
      {
        p_session_id: 'upcoming',
        p_capacity: 3,
        p_starts_at: '2026-12-29T03:00:00.000Z',
        p_ends_at: '2026-12-29T04:00:00.000Z',
      },
    ]);
    expect([inserted, deleted]).toEqual([[], []]);
  });

  it.each([
    ['Weekly', 'weekly'],
    ['Monthly', 'monthly'],
  ] as const)(
    'keeps started Sessions after a change to %s without them',
    async (_, mode) => {
      const { res, deleted, inserted, updated } = await save(rows, {
        slots: slots('2027-01-05'),
        scheduleConfig: { mode },
      });
      expect(res.error).toBeNull();
      expect(deleted).toEqual(['upcoming']);
      expect(updated).toEqual([]);
      expect(inserted).toHaveLength(1);
    },
  );

  it('keeps and never writes a date the form did not load', async () => {
    const { res, updated, deleted } = await save([...rows, other], {
      maxGroupSize: 9,
    });
    expect(res.error).toBeNull();
    expect(updated.map((u) => u.p_session_id)).toEqual(['upcoming']);
    expect(deleted).toEqual([]);
  });

  it('adds no second Session for a date another form added', async () => {
    const { inserted, updated } = await save(
      [...rows, row('other', '2026-12-30T03:00:00.000Z', { booked_seats: 6 })],
      {
        slots: { ...ALL, ...slots('2026-12-30') },
        maxGroupSize: 2,
      },
    );
    expect(inserted).toEqual([]);
    expect(updated.map((u) => u.p_session_id)).toEqual(['upcoming']);
  });

  it('adds no second Session for a past date and time', async () => {
    const { res, inserted, updated } = await save(rows, {
      loadedSessions: loadedOf(upcoming),
      maxGroupSize: 1,
    });
    expect(res.error).toBeNull();
    expect(inserted).toEqual([]);
    expect(updated.map((u) => u.p_session_id)).toEqual(['upcoming']);
  });

  it.each([
    ['deleted', rows],
    ['cancelled', [...rows, { ...other, status: 'cancelled' }]],
  ])('does not bring back a date %s elsewhere', async (_, existing) => {
    const { res, inserted } = await save(existing, {
      slots: { ...ALL, ...slots('2026-12-30') },
      loadedSessions: loadedOf(...rows, other),
    });
    expect(res.error).toBeNull();
    expect(inserted).toEqual([]);
  });

  it('refuses when the only upcoming date left was removed elsewhere', async () => {
    const { res, calls } = await save(rows, {
      slots: slots('2026-12-30'),
      loadedSessions: loadedOf(upcoming, other),
    });
    expect(res.error).toMatch(/changed elsewhere/);
    expect(calls).toHaveLength(2);
  });

  it('refuses removing a loaded date that has Bookings, before any write', async () => {
    const booked = { ...upcoming, booked_seats: 2 };
    const { res, calls } = await save([past, running, booked, other], {
      slots: slots('2026-12-30'),
      loadedSessions: loadedOf(past, running, booked, other),
    });
    expect(res.error).toBe(
      'Cannot remove the session on Tue 29 Dec 2026 at 10:00 because 2 guest seat(s) are already booked.',
    );
    expect(calls).toHaveLength(2);
  });

  it('adds again a loaded date that the Host removed here, not an untouched one', async () => {
    const third = row('third', '2026-12-31T03:00:00.000Z');
    const { inserted } = await save(rows, {
      slots: { ...ALL, ...slots('2026-12-30', '2026-12-31') },
      loadedSessions: loadedOf(...rows, other, third),
      removedSessionTimes: ['2026-12-30|10:00'],
    });
    expect(inserted.map((s) => s.starts_at)).toEqual([other.starts_at]);
  });

  it('refuses a new time that has passed, before any write', async () => {
    const { res, calls } = await save(rows, {
      slots: { ...ALL, '2026-12-22': ['09:00', '10:00'] },
    });
    expect(res.error).toBe(
      '09:00 today has already passed. Remove it to save.',
    );
    expect(calls).toHaveLength(2);
  });

  it('does not refuse a loaded date that started since and was deleted elsewhere', async () => {
    const { res, inserted } = await save([past, upcoming], {
      loadedSessions: loadedOf(...rows),
    });
    expect(res.error).toBeNull();
    expect(inserted).toEqual([]);
  });

  it('deletes nothing for a caller that does not say what it loaded', async () => {
    const { res, deleted } = await save([...rows, other], {
      slots: slots('2026-12-30'),
      loadedSessions: undefined,
    });
    expect(res.error).toBeNull();
    expect(deleted).toEqual([]);
  });
});

describe('updateListingWithSessions that fails part way', () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date('2026-12-01T00:00:00.000Z'));
  });
  afterEach(() => vi.useRealTimers());

  const input: HostListingInput = {
    ...INPUT,
    status: 'published',
    sessions: undefined,
    slots: { '2026-12-20': ['10:00'], '2026-12-22': ['10:00'] },
  };
  const existing = [
    existingSession(),
    existingSession({ id: 'ss2', starts_at: '2026-12-21T03:00:00.000Z' }),
  ];
  const save = async (o: Parameters<typeof updateResponder>[0]) => {
    const { client, calls } = recordingClient(
      updateResponder({ existing: ok(existing), ...o }),
    );
    const res = await updateListingWithSessions(
      'l1',
      {
        ...input,
        loadedSessions: existing.map((s) => ({
          id: s.id,
          startsAt: s.starts_at,
        })),
      },
      { client },
    );
    const sent = calls
      .filter((c) => c.target === 'from:sessions')
      .flatMap((c) => c.ops.filter(([name]) => name === 'insert'))
      .flatMap(([, args]) => args[0] as { id: string }[]);
    return { res, ids: sent.map((s) => s.id) };
  };

  it('returns nothing new when an update fails', async () => {
    const { res } = await save({ rpc: fail('no') });
    expect(res).toEqual({ listing: null, error: 'no', listingSaved: true });
  });

  it('returns the Sessions it inserted when the delete fails', async () => {
    const { res, ids } = await save({ remove: [fail('fk')] });
    expect(res.listingSaved).toBe(true);
    expect(res.insertedSessions).toMatchObject([
      {
        id: ids[0],
        startsAt: '2026-12-22T03:00:00.000Z',
        dateIso: '2026-12-22',
        startTime: '10:00',
      },
    ]);
    expect(res.unconfirmedSessions).toBeUndefined();
  });

  it('returns the Sessions it tried to insert when the insert gives an error', async () => {
    const { res, ids } = await save({ sessions: [fail('Failed to fetch')] });
    expect(res.unconfirmedSessions).toEqual([
      { id: ids[0], startsAt: '2026-12-22T03:00:00.000Z' },
    ]);
    expect(res.insertedSessions).toBeUndefined();
  });
});
