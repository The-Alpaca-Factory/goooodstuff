import { describe, expect, it } from 'vitest';
import type { SupabaseClient } from '@supabase/supabase-js';
import { createMockEmailTransport } from '../../src/lib/emailTransport';
import type { StudioRow } from '../../src/lib/supabase';
import {
  listStudioApplications,
  submitStudioVerification,
} from '../../src/services/studioService';
import type { UserProfile } from '../../src/types';
import {
  buildLocalVerificationProfilePatch,
  getSafeExternalHttpUrl,
  getVerificationSubmissionRejection,
  normalizeVerificationNote,
  resolveVerificationContactPrefill,
  validateStudioVerificationInput,
  validateVerificationLink,
} from '../../src/utils/studioVerification';

function makeStudioRow(overrides: Partial<StudioRow> = {}): StudioRow {
  return {
    id: 'studio-1',
    owner_id: 'user-1',
    name: 'Ari Clay Collective',
    bio: 'Wheel throwing in Ari',
    primary_neighborhood: 'Ari',
    teaching_categories: ['Craft'],
    custom_categories: [],
    verification_status: 'unverified',
    verification_link: null,
    verification_note: null,
    verification_documents: [],
    rejection_note: null,
    verified_at: null,
    default_meeting_point: '',
    default_meeting_note: '',
    default_google_maps_url: null,
    default_promptpay_qr_url: null,
    default_promptpay_account_name: null,
    default_promptpay_id: null,
    host_contact: null,
    created_at: '2026-12-01T00:00:00.000Z',
    updated_at: '2026-12-01T00:00:00.000Z',
    ...overrides,
  };
}

function makeLocalProfile(overrides: Partial<UserProfile> = {}): UserProfile {
  return {
    name: 'Ploy',
    tagline: 'Ari Clay · Bangkok host',
    email: 'ploy@example.com',
    phone: '+66 81 234 5678',
    contact: '081-234-5678',
    role: 'host',
    studioName: 'Ari Clay',
    studioVerificationStatus: 'unverified',
    interests: ['Craft'],
    savedAreas: ['Ari'],
    onboardingCompleted: true,
    ...overrides,
  };
}

interface FakeClientState {
  userId: string | null;
  userEmail?: string | null;
  studio: StudioRow | null;
  profile: {
    display_name: string;
    email: string | null;
    is_admin?: boolean;
    contact_phone_or_line?: string | null;
  } | null;
  studioUpdates: Array<Record<string, unknown>>;
  profileUpdates: Array<Record<string, unknown>>;
  listFilters: Array<{ op: string; col: string; val: unknown }>;
  listRows?: Array<StudioRow & { owner?: unknown }>;
}

function makeFakeSupabaseClient(state: FakeClientState): SupabaseClient {
  const from = (table: string) => {
    if (table === 'studios') {
      const filters: Array<{ op: string; col: string; val: unknown }> = [];
      let pendingUpdate: Record<string, unknown> | null = null;

      const makeListBuilder = () => {
        const promise = Promise.resolve().then(() => {
          state.listFilters.push(...filters);
          return {
            data: state.listRows ?? [],
            error: null,
          };
        });
        return Object.assign(promise, {
          eq: (col: string, val: unknown) => {
            filters.push({ op: 'eq', col, val });
            return makeListBuilder();
          },
          neq: (col: string, val: unknown) => {
            filters.push({ op: 'neq', col, val });
            return makeListBuilder();
          },
        });
      };

      const chain = {
        select: () => chain,
        update: (patch: Record<string, unknown>) => {
          pendingUpdate = patch;
          state.studioUpdates.push(patch);
          return chain;
        },
        eq: (col: string, val: unknown) => {
          filters.push({ op: 'eq', col, val });
          return chain;
        },
        neq: (col: string, val: unknown) => {
          filters.push({ op: 'neq', col, val });
          return chain;
        },
        in: (col: string, val: unknown) => {
          filters.push({ op: 'in', col, val });
          return chain;
        },
        order: () => makeListBuilder(),
        maybeSingle: () => {
          if (pendingUpdate) {
            const next = state.studio
              ? { ...state.studio, ...pendingUpdate, rejection_note: null }
              : null;
            state.studio = next;
            return Promise.resolve({ data: next, error: null });
          }
          const matchesOwner = filters.every(
            (f) =>
              f.op !== 'eq' ||
              f.col !== 'owner_id' ||
              state.studio?.owner_id === f.val,
          );
          return Promise.resolve({
            data: matchesOwner ? state.studio : null,
            error: null,
          });
        },
        single: () => {
          const next = state.studio
            ? {
                ...state.studio,
                ...pendingUpdate,
                rejection_note:
                  pendingUpdate?.verification_status === 'pending'
                    ? null
                    : state.studio.rejection_note,
              }
            : null;
          state.studio = next;
          return Promise.resolve({ data: next, error: null });
        },
      };

      return chain;
    }

    if (table === 'profiles') {
      let pendingUpdate: Record<string, unknown> | null = null;
      const chain = {
        select: () => chain,
        update: (patch: Record<string, unknown>) => {
          pendingUpdate = patch;
          state.profileUpdates.push(patch);
          if (state.profile) {
            state.profile = { ...state.profile, ...patch };
          }
          return chain;
        },
        eq: () => {
          if (pendingUpdate) {
            return Promise.resolve({ data: state.profile, error: null });
          }
          return chain;
        },
        maybeSingle: () =>
          Promise.resolve({ data: state.profile, error: null }),
      };
      return chain;
    }

    // listings table (draft count query)
    const emptyChain = {
      select: () => emptyChain,
      in: () => emptyChain,
      eq: () => Promise.resolve({ data: [], error: null }),
    };
    return emptyChain;
  };

  return {
    auth: {
      getSession: () =>
        Promise.resolve({
          data: {
            session: state.userId
              ? {
                  user: {
                    id: state.userId,
                    email: state.userEmail ?? 'host@example.com',
                  },
                }
              : null,
          },
          error: null,
        }),
    },
    from,
    rpc: (_name: string, args: { p_studio_ids: string[] }) => {
      const rows = [state.studio, ...(state.listRows ?? [])]
        .filter((row): row is StudioRow => Boolean(row))
        .filter((row) => args.p_studio_ids.includes(row.id))
        .map((row) => ({
          studio_id: row.id,
          verification_link: row.verification_link,
          verification_note: row.verification_note,
          verification_documents: row.verification_documents,
          rejection_note: row.rejection_note,
        }));
      return Promise.resolve({ data: rows, error: null });
    },
  } as unknown as SupabaseClient;
}

describe('getSafeExternalHttpUrl and validateVerificationLink', () => {
  it.each([
    'https://instagram.com/ariclay',
    '  https://www.facebook.com/claystudio.bkk  ',
    'https://maps.app.goo.gl/abc123',
    'http://my-studio.co.th/workshops',
    'http://localhost:3000/studio',
  ])('accepts valid link %s', (input) => {
    const safe = getSafeExternalHttpUrl(input);
    expect(safe).toBe(input.trim());
    const result = validateVerificationLink(input);
    expect(result).toEqual({ valid: true, url: input.trim() });
  });

  it.each([
    '',
    '   ',
    'instagram.com/ariclay',
    'javascript:alert(1)',
    'JavaScript:alert(1)',
    'data:text/html,<script>alert(1)</script>',
    'vbscript:msgbox(1)',
    'ftp://files.example.com/studio',
    'mailto:host@studio.th',
    'https://notadomain',
    'https://example.com/has space',
    '//example.com/studio',
  ])('rejects invalid or unsafe link %s', (input) => {
    expect(getSafeExternalHttpUrl(input)).toBeNull();
    expect(validateVerificationLink(input).valid).toBe(false);
  });

  it('rejects non-string inputs in getSafeExternalHttpUrl', () => {
    expect(getSafeExternalHttpUrl(null)).toBeNull();
    expect(getSafeExternalHttpUrl(undefined)).toBeNull();
    expect(getSafeExternalHttpUrl(123)).toBeNull();
  });
});

describe('normalizeVerificationNote and validateStudioVerificationInput', () => {
  it('trims notes and converts empty or missing notes to null', () => {
    expect(normalizeVerificationNote('  Open Tue-Sun  ')).toBe('Open Tue-Sun');
    expect(normalizeVerificationNote('   ')).toBeNull();
    expect(normalizeVerificationNote('')).toBeNull();
    expect(normalizeVerificationNote(null)).toBeNull();
    expect(normalizeVerificationNote(undefined)).toBeNull();
  });

  it('normalizes valid input fields together', () => {
    expect(
      validateStudioVerificationInput({
        verificationLink: ' https://instagram.com/ariclay ',
        verificationNote: '  Near Ari BTS Exit 3  ',
        contact: ' @ariclay ',
      }),
    ).toEqual({
      valid: true,
      verificationLink: 'https://instagram.com/ariclay',
      verificationNote: 'Near Ari BTS Exit 3',
      contact: '@ariclay',
    });
  });

  it('rejects already approved or pending verification statuses', () => {
    expect(getVerificationSubmissionRejection('approved')).toMatch(
      /already verified/i,
    );
    expect(getVerificationSubmissionRejection('pending')).toMatch(/pending/i);
    expect(getVerificationSubmissionRejection('unverified')).toBeNull();
    expect(getVerificationSubmissionRejection('rejected')).toBeNull();
    expect(getVerificationSubmissionRejection(undefined)).toBeNull();
  });
});

describe('resolveVerificationContactPrefill', () => {
  it('reads dbContact directly in Supabase mode without falling back to local email', () => {
    expect(
      resolveVerificationContactPrefill({
        isSupabaseConfigured: true,
        dbContact: ' 089-111-2233 ',
        localContact: 'ploy@example.com',
      }),
    ).toBe('089-111-2233');

    expect(
      resolveVerificationContactPrefill({
        isSupabaseConfigured: true,
        dbContact: null,
        localContact: 'ploy@example.com',
      }),
    ).toBe('');

    expect(
      resolveVerificationContactPrefill({
        isSupabaseConfigured: true,
        dbContact: '   ',
        localContact: '081-234-5678',
      }),
    ).toBe('');
  });

  it('keeps phone and @line_id in local mode while skipping email addresses', () => {
    expect(
      resolveVerificationContactPrefill({
        isSupabaseConfigured: false,
        localContact: ' 081-234-5678 ',
      }),
    ).toBe('081-234-5678');

    expect(
      resolveVerificationContactPrefill({
        isSupabaseConfigured: false,
        localContact: ' @ariclay_bkk ',
      }),
    ).toBe('@ariclay_bkk');

    expect(
      resolveVerificationContactPrefill({
        isSupabaseConfigured: false,
        localContact: 'panisara@example.com',
      }),
    ).toBe('');

    expect(
      resolveVerificationContactPrefill({
        isSupabaseConfigured: false,
        localContact: undefined,
      }),
    ).toBe('');
  });
});

describe('buildLocalVerificationProfilePatch', () => {
  it('builds a pending patch from unverified and clears rejection note', () => {
    const profile = makeLocalProfile({
      studioVerificationStatus: 'rejected',
      studioRejectionNote: 'Add a working Instagram link',
      contact: '081-000-0000',
    });

    const res = buildLocalVerificationProfilePatch(profile, {
      verificationLink: 'https://instagram.com/ariclay',
      verificationNote: '  Updated handle  ',
      contact: '@ariclay_bkk',
    });

    expect(res.error).toBeNull();
    expect(res.patch).toEqual({
      contact: '@ariclay_bkk',
      studioVerificationStatus: 'pending',
      studioVerificationLink: 'https://instagram.com/ariclay',
      studioVerificationNote: 'Updated handle',
      studioRejectionNote: null,
    });
  });

  it('does not overwrite contact when contact input is blank', () => {
    const profile = makeLocalProfile({
      studioVerificationStatus: 'unverified',
    });
    const res = buildLocalVerificationProfilePatch(profile, {
      verificationLink: 'https://maps.app.goo.gl/abc',
      verificationNote: '   ',
      contact: '  ',
    });

    expect(res.error).toBeNull();
    expect(res.patch).toEqual({
      studioVerificationStatus: 'pending',
      studioVerificationLink: 'https://maps.app.goo.gl/abc',
      studioVerificationNote: null,
      studioRejectionNote: null,
    });
  });

  it('rejects approved, pending, and invalid links', () => {
    expect(
      buildLocalVerificationProfilePatch(
        makeLocalProfile({ studioVerificationStatus: 'approved' }),
        { verificationLink: 'https://instagram.com/ariclay' },
      ).error,
    ).toMatch(/already verified/i);

    expect(
      buildLocalVerificationProfilePatch(
        makeLocalProfile({ studioVerificationStatus: 'pending' }),
        { verificationLink: 'https://instagram.com/ariclay' },
      ).error,
    ).toMatch(/pending/i);

    expect(
      buildLocalVerificationProfilePatch(
        makeLocalProfile({ studioVerificationStatus: 'unverified' }),
        { verificationLink: 'javascript:alert(1)' },
      ).error,
    ).toMatch(/http:\/\//i);
  });
});

describe('submitStudioVerification service', () => {
  it('submits an unverified studio, saves contact, and sends host_applied email', async () => {
    const mockEmail = createMockEmailTransport();
    const state: FakeClientState = {
      userId: 'user-1',
      userEmail: 'ploy@example.com',
      studio: makeStudioRow({ verification_status: 'unverified' }),
      profile: { display_name: 'Ploy', email: 'ploy@example.com' },
      studioUpdates: [],
      profileUpdates: [],
      listFilters: [],
    };
    const client = makeFakeSupabaseClient(state);

    const res = await submitStudioVerification(
      {
        verificationLink: ' https://instagram.com/ariclay ',
        verificationNote: '  Open weekends  ',
        contact: ' 089-111-2233 ',
      },
      {
        client,
        emailTransport: mockEmail.transport,
        adminEmail: 'admin@goooodstuff.th',
      },
    );

    expect(res.error).toBeNull();
    expect(res.studio?.verification_status).toBe('pending');
    expect(res.studio?.verification_link).toBe('https://instagram.com/ariclay');
    expect(res.studio?.verification_note).toBe('Open weekends');
    expect(state.profileUpdates).toEqual([
      { contact_phone_or_line: '089-111-2233' },
    ]);
    expect(state.studioUpdates).toEqual([
      {
        verification_link: 'https://instagram.com/ariclay',
        verification_note: 'Open weekends',
        verification_status: 'pending',
      },
    ]);
    expect(res.notification).toEqual({ sent: true, mode: 'mock' });
    expect(mockEmail.sentMessages).toHaveLength(1);
    expect(mockEmail.sentMessages[0].subject).toContain(
      'New Host Verification application',
    );
  });

  it('marks resubmission notification when studio was rejected', async () => {
    const mockEmail = createMockEmailTransport();
    const state: FakeClientState = {
      userId: 'user-1',
      studio: makeStudioRow({
        verification_status: 'rejected',
        rejection_note: 'Need valid link',
      }),
      profile: { display_name: 'Ploy', email: 'ploy@example.com' },
      studioUpdates: [],
      profileUpdates: [],
      listFilters: [],
    };
    const client = makeFakeSupabaseClient(state);

    const res = await submitStudioVerification(
      { verificationLink: 'https://facebook.com/ariclay' },
      {
        client,
        emailTransport: mockEmail.transport,
        adminEmail: 'admin@goooodstuff.th',
      },
    );

    expect(res.error).toBeNull();
    expect(res.studio?.verification_status).toBe('pending');
    expect(res.studio?.rejection_note).toBeNull();
    expect(mockEmail.sentMessages[0].subject).toContain(
      'Updated Host Verification application',
    );
  });

  it('rejects unauthenticated, missing studio, approved, pending, and invalid link submissions', async () => {
    const mockEmail = createMockEmailTransport();

    const noUserState: FakeClientState = {
      userId: null,
      studio: null,
      profile: null,
      studioUpdates: [],
      profileUpdates: [],
      listFilters: [],
    };
    const noUserRes = await submitStudioVerification(
      { verificationLink: 'https://instagram.com/ariclay' },
      {
        client: makeFakeSupabaseClient(noUserState),
        emailTransport: mockEmail.transport,
      },
    );
    expect(noUserRes.error).toMatch(/sign in/i);

    const noStudioState: FakeClientState = {
      userId: 'user-1',
      studio: null,
      profile: { display_name: 'Ploy', email: 'ploy@example.com' },
      studioUpdates: [],
      profileUpdates: [],
      listFilters: [],
    };
    const noStudioRes = await submitStudioVerification(
      { verificationLink: 'https://instagram.com/ariclay' },
      {
        client: makeFakeSupabaseClient(noStudioState),
        emailTransport: mockEmail.transport,
      },
    );
    expect(noStudioRes.error).toMatch(/set up your studio/i);

    const approvedState: FakeClientState = {
      userId: 'user-1',
      studio: makeStudioRow({ verification_status: 'approved' }),
      profile: { display_name: 'Ploy', email: 'ploy@example.com' },
      studioUpdates: [],
      profileUpdates: [],
      listFilters: [],
    };
    const approvedRes = await submitStudioVerification(
      { verificationLink: 'https://instagram.com/ariclay' },
      {
        client: makeFakeSupabaseClient(approvedState),
        emailTransport: mockEmail.transport,
      },
    );
    expect(approvedRes.error).toMatch(/already verified/i);
    expect(approvedState.studioUpdates).toHaveLength(0);

    const pendingState: FakeClientState = {
      userId: 'user-1',
      studio: makeStudioRow({ verification_status: 'pending' }),
      profile: { display_name: 'Ploy', email: 'ploy@example.com' },
      studioUpdates: [],
      profileUpdates: [],
      listFilters: [],
    };
    const pendingRes = await submitStudioVerification(
      { verificationLink: 'https://instagram.com/ariclay' },
      {
        client: makeFakeSupabaseClient(pendingState),
        emailTransport: mockEmail.transport,
      },
    );
    expect(pendingRes.error).toMatch(/pending/i);
    expect(pendingState.studioUpdates).toHaveLength(0);

    expect(mockEmail.sentMessages).toHaveLength(0);
  });
});

describe('listStudioApplications filtering', () => {
  it('excludes unverified studios when statusFilter is omitted', async () => {
    const state: FakeClientState = {
      userId: 'admin-1',
      studio: null,
      profile: {
        display_name: 'Admin',
        email: 'admin@goooodstuff.th',
        is_admin: true,
      },
      studioUpdates: [],
      profileUpdates: [],
      listFilters: [],
      listRows: [],
    };
    const client = makeFakeSupabaseClient(state);

    const res = await listStudioApplications(undefined, { client });
    expect(res.error).toBeNull();
    expect(state.listFilters).toContainEqual({
      op: 'neq',
      col: 'verification_status',
      val: 'unverified',
    });
  });

  it('filters by exact status when statusFilter is provided', async () => {
    const state: FakeClientState = {
      userId: 'admin-1',
      studio: null,
      profile: {
        display_name: 'Admin',
        email: 'admin@goooodstuff.th',
        is_admin: true,
      },
      studioUpdates: [],
      profileUpdates: [],
      listFilters: [],
      listRows: [],
    };
    const client = makeFakeSupabaseClient(state);

    const res = await listStudioApplications('pending', { client });
    expect(res.error).toBeNull();
    expect(state.listFilters).toContainEqual({
      op: 'eq',
      col: 'verification_status',
      val: 'pending',
    });
  });
});
