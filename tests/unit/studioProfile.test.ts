import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { SupabaseClient } from '@supabase/supabase-js';
import { createMockEmailTransport } from '../../src/lib/emailTransport';
import type { StudioRow } from '../../src/lib/supabase';
import {
  submitHostApplication,
  updateStudioProfile,
} from '../../src/services/studioService';
import { loadInitialState, STORAGE_KEY } from '../../src/store/persistedState';
import type { UserProfile } from '../../shared/types';
import {
  applyStudioProfileUpdateToUserProfile,
  buildInitialStudioProfileForm,
  getSafeGoogleMapsUrl,
  getStudioVerificationNotice,
  HOST_BIO_MAX_LENGTH,
  isStudioProfileComplete,
  normalizeStudioProfileInput,
  STUDIO_BIO_MAX_LENGTH,
  STUDIO_CATEGORY_OPTIONS,
  validateStudioProfileForm,
  type StudioProfileFormValues,
} from '../../src/utils/studioProfile';

function makeProfile(overrides: Partial<UserProfile> = {}): UserProfile {
  return {
    name: 'Ploy',
    tagline: 'Ari Clay · Bangkok host',
    email: 'ploy@example.com',
    phone: '+66 89 111 2233',
    role: 'host',
    studioName: 'Ari Clay Collective',
    hostBio: 'Wheel throwing in Ari',
    studioVerificationStatus: 'unverified',
    interests: ['Craft'],
    customCategories: ['Wheel Throwing'],
    savedAreas: ['Ari'],
    onboardingCompleted: true,
    ...overrides,
  };
}

function makeFormValues(
  overrides: Partial<StudioProfileFormValues> = {},
): StudioProfileFormValues {
  return {
    photoUrl: '',
    name: 'Ari Clay',
    bio: '',
    address: '',
    primaryNeighborhood: 'Ari',
    lineOfficialAccount: '',
    socialLinks: [''],
    teachingCategories: [],
    hosts: [
      {
        id: 'owner',
        name: 'Ploy',
        bio: '',
        photoUrl: '',
        isOwner: true,
      },
    ],
    ...overrides,
  };
}

function makeStudioRow(overrides: Partial<StudioRow> = {}): StudioRow {
  return {
    id: 'studio-1',
    owner_id: 'user-1',
    name: 'Ari Clay Collective',
    slug: 'ari-clay-collective',
    bio: 'Sunlit stoneware studio in Ari.',
    photo_url: null,
    primary_neighborhood: 'Ari',
    teaching_categories: ['Craft', 'Culture'],
    custom_categories: ['Wheel Throwing', 'Glazing'],
    social_links: [],
    hosts: [],
    verification_status: 'unverified',
    verification_link: null,
    verification_note: null,
    verification_documents: [],
    rejection_note: null,
    verified_at: null,
    default_meeting_point: '',
    default_meeting_note: '',
    default_google_maps_url: null,
    host_contact: null,
    created_at: '2026-12-10T00:00:00Z',
    updated_at: '2026-12-10T00:00:00Z',
    ...overrides,
  };
}

describe('studioProfile helpers', () => {
  it('exports bio limits and the 7 studio category options', () => {
    expect(STUDIO_BIO_MAX_LENGTH).toBe(300);
    expect(HOST_BIO_MAX_LENGTH).toBe(300);
    expect(STUDIO_CATEGORY_OPTIONS).toEqual([
      'Craft',
      'Food',
      'Wellness',
      'Outdoor',
      'Culture',
      'Social',
      'Kids',
    ]);
  });

  it('checks whether a studio profile is complete', () => {
    expect(isStudioProfileComplete(null)).toBe(false);
    expect(isStudioProfileComplete(undefined)).toBe(false);
    expect(isStudioProfileComplete(makeStudioRow())).toBe(true);
    expect(isStudioProfileComplete(makeStudioRow({ name: '   ' }))).toBe(false);
    expect(isStudioProfileComplete(makeStudioRow({ bio: '' }))).toBe(false);
    expect(
      isStudioProfileComplete(
        makeStudioRow({ bio: null as unknown as string }),
      ),
    ).toBe(false);
    expect(
      isStudioProfileComplete(makeStudioRow({ teaching_categories: [] })),
    ).toBe(false);
  });

  it('builds initial form values from studio when present', () => {
    const studio = makeStudioRow({
      photo_url: '  https://cdn.example.com/studio.jpg  ',
      name: '  Ari Clay Studio  ',
      bio: '  Handbuilt ceramics  ',
      primary_neighborhood: 'Sathorn',
      default_meeting_point: '  Ari Clay Studio, Soi Ari 4  ',
      host_contact: '  @ariclay  ',
      social_links: [
        '  https://instagram.com/ariclay  ',
        '',
        'https://instagram.com/ariclay',
        'https://ariclay.com',
      ],
      teaching_categories: ['Craft', 'InvalidCat', 'Craft'],
      hosts: [
        {
          id: 'owner',
          name: '  Ploy  ',
          bio: '  Lead potter  ',
          photoUrl: '  https://cdn.example.com/ploy.jpg  ',
          isOwner: true,
        },
        {
          id: 'host-2',
          name: '  Mint  ',
          bio: '  Glaze specialist  ',
          photoUrl: '',
          isOwner: false,
        },
      ],
    });

    expect(buildInitialStudioProfileForm(studio, 'Fallback Name')).toEqual({
      photoUrl: 'https://cdn.example.com/studio.jpg',
      name: 'Ari Clay Studio',
      bio: 'Handbuilt ceramics',
      address: 'Ari Clay Studio, Soi Ari 4',
      primaryNeighborhood: 'Sathorn',
      lineOfficialAccount: '@ariclay',
      socialLinks: ['https://instagram.com/ariclay', 'https://ariclay.com'],
      teachingCategories: ['Craft'],
      hosts: [
        {
          id: 'owner',
          name: 'Ploy',
          bio: 'Lead potter',
          photoUrl: 'https://cdn.example.com/ploy.jpg',
          isOwner: true,
        },
        {
          id: 'host-2',
          name: 'Mint',
          bio: 'Glaze specialist',
          photoUrl: '',
          isOwner: false,
        },
      ],
    });
  });

  it('seeds default socialLinks and owner host entry when studio has none', () => {
    const studio = makeStudioRow({
      photo_url: null,
      social_links: [],
      hosts: [],
      primary_neighborhood: '',
    });

    expect(buildInitialStudioProfileForm(studio, '  Ploy K.  ')).toMatchObject({
      photoUrl: '',
      primaryNeighborhood: 'Bangkok',
      socialLinks: [''],
      hosts: [
        {
          id: 'owner',
          name: 'Ploy K.',
          bio: '',
          photoUrl: '',
          isOwner: true,
        },
      ],
    });

    expect(buildInitialStudioProfileForm(null)).toEqual({
      photoUrl: '',
      name: '',
      bio: '',
      address: '',
      primaryNeighborhood: 'Bangkok',
      lineOfficialAccount: '',
      socialLinks: [''],
      teachingCategories: [],
      hosts: [
        {
          id: 'owner',
          name: '',
          bio: '',
          photoUrl: '',
          isOwner: true,
        },
      ],
    });
  });

  it('validates required name, 300-char bio limits, and http/https social links', () => {
    const overLimit = 'a'.repeat(301);
    const atLimit = 'a'.repeat(300);

    expect(
      validateStudioProfileForm(
        makeFormValues({
          name: '   ',
          bio: overLimit,
          socialLinks: ['https://instagram.com/ok', 'instagram.com/no-scheme'],
          hosts: [{ id: 'owner', name: 'Ploy', bio: overLimit, isOwner: true }],
        }),
      ),
    ).toEqual({
      name: 'Studio name is required.',
      bio: 'Studio bio must be 300 characters or fewer.',
      socialLinks:
        'Enter a valid website or social link starting with https:// or http://.',
      hosts: 'Host bio must be 300 characters or fewer.',
    });

    expect(
      validateStudioProfileForm(
        makeFormValues({
          socialLinks: ['javascript:alert(1)'],
        }),
      ).socialLinks,
    ).toBe(
      'Enter a valid website or social link starting with https:// or http://.',
    );

    expect(
      validateStudioProfileForm(
        makeFormValues({
          socialLinks: ['https://example.com/with space'],
        }),
      ).socialLinks,
    ).toBeTruthy();

    expect(
      validateStudioProfileForm(
        makeFormValues({
          name: 'Ari Clay',
          bio: atLimit,
          socialLinks: [
            '  ',
            'https://instagram.com/ariclay',
            'http://ariclay.th',
          ],
          hosts: [{ id: 'owner', name: 'Ploy', bio: atLimit, isOwner: true }],
        }),
      ),
    ).toEqual({});
  });

  it('normalizes safe https:// Google Maps URLs', () => {
    expect(getSafeGoogleMapsUrl('  https://maps.app.goo.gl/abc  ')).toBe(
      'https://maps.app.goo.gl/abc',
    );
    expect(
      getSafeGoogleMapsUrl(
        'https://www.google.com/maps/place/Ari/@13.7796,100.5447,17z',
      ),
    ).toBe('https://www.google.com/maps/place/Ari/@13.7796,100.5447,17z');
    expect(getSafeGoogleMapsUrl('http://maps.google.com/?q=ari')).toBeNull();
    expect(getSafeGoogleMapsUrl('https://localhost:3000/maps')).toBeNull();
    expect(getSafeGoogleMapsUrl('   ')).toBeNull();
  });

  it('normalizes form input, derives neighborhood from address, and cleans social links and hosts', () => {
    expect(
      normalizeStudioProfileInput(
        makeFormValues({
          photoUrl: '  https://cdn.example.com/studio.jpg  ',
          name: '  Ari Clay  ',
          bio: '  Cozy studio  ',
          address: '  12 Soi Thonglor 13, Bangkok  ',
          primaryNeighborhood: 'Ari',
          lineOfficialAccount: '  @ariclay  ',
          socialLinks: [
            '  https://instagram.com/ariclay  ',
            '   ',
            'https://instagram.com/ariclay',
            'https://ariclay.com',
          ],
          teachingCategories: ['Craft', 'Craft', 'Food'],
          hosts: [
            {
              id: 'owner',
              name: '  ',
              bio: '  ',
              photoUrl: '  ',
              isOwner: true,
            },
            {
              id: 'empty-cohost',
              name: '   ',
              bio: ' ',
              photoUrl: '',
              isOwner: false,
            },
            {
              id: 'cohost-1',
              name: '  Mint  ',
              bio: '  Pottery teacher  ',
              photoUrl: '  https://cdn.example.com/mint.jpg  ',
              isOwner: false,
            },
          ],
        }),
      ),
    ).toEqual({
      photoUrl: 'https://cdn.example.com/studio.jpg',
      name: 'Ari Clay',
      bio: 'Cozy studio',
      address: '12 Soi Thonglor 13, Bangkok',
      primaryNeighborhood: 'Thonglor',
      lineOfficialAccount: '@ariclay',
      socialLinks: ['https://instagram.com/ariclay', 'https://ariclay.com'],
      teachingCategories: ['Craft', 'Food'],
      hosts: [
        {
          id: 'owner',
          name: '',
          bio: '',
          isOwner: true,
        },
        {
          id: 'cohost-1',
          name: 'Mint',
          bio: 'Pottery teacher',
          photoUrl: 'https://cdn.example.com/mint.jpg',
        },
      ],
    });

    // Falls back to existing primaryNeighborhood when address has no preset match, then Bangkok
    expect(
      normalizeStudioProfileInput(
        makeFormValues({
          address: '123 Silom Road, Bangkok',
          primaryNeighborhood: 'Sathorn',
        }),
      ).primaryNeighborhood,
    ).toBe('Sathorn');

    expect(
      normalizeStudioProfileInput(
        makeFormValues({
          address: '123 Silom Road',
          primaryNeighborhood: '   ',
        }),
      ).primaryNeighborhood,
    ).toBe('Bangkok');
  });

  it('updates UserProfile while preserving approved verification status', () => {
    const approvedProfile = makeProfile({
      studioVerificationStatus: 'approved',
    });

    const updated = applyStudioProfileUpdateToUserProfile(approvedProfile, {
      photoUrl: 'https://cdn.example.com/studio.jpg',
      name: 'Ari Clay Atelier',
      bio: 'Updated studio bio',
      address: 'Sukhumvit Soi 39',
      primaryNeighborhood: 'Phrom Phong',
      lineOfficialAccount: '@ariclay.bkk',
      socialLinks: ['https://instagram.com/ariclay'],
      teachingCategories: ['Craft', 'Culture'],
      hosts: [{ id: 'owner', name: 'Ploy', bio: '', isOwner: true }],
      defaultGoogleMapsUrl: 'https://maps.app.goo.gl/soi39',
      defaultMeetingNote: 'Ring intercom 2B',
      customCategories: ['Porcelain'],
    });

    expect(updated.studioVerificationStatus).toBe('approved');
    expect(updated.studioName).toBe('Ari Clay Atelier');
    expect(updated.hostBio).toBe('Updated studio bio');
    expect(updated.defaultMeetingPoint).toBe('Sukhumvit Soi 39');
    expect(updated.defaultGoogleMapsUrl).toBe('https://maps.app.goo.gl/soi39');
    expect(updated.defaultMeetingNote).toBe('Ring intercom 2B');
    expect(updated.hostContact).toBe('@ariclay.bkk');
    expect(updated.tagline).toBe('Ari Clay Atelier · Bangkok host');
    expect(updated.savedAreas).toEqual(['Phrom Phong']);
    expect(updated.interests).toEqual(['Craft', 'Culture']);
    expect(updated.customCategories).toEqual(['Porcelain']);
  });

  it('preserves pending/rejected status and defaults undefined to unverified', () => {
    expect(
      applyStudioProfileUpdateToUserProfile(
        makeProfile({ studioVerificationStatus: 'pending' }),
        {
          photoUrl: null,
          name: 'Studio P',
          bio: '',
          address: '',
          primaryNeighborhood: 'Ari',
          lineOfficialAccount: null,
          socialLinks: [],
          teachingCategories: [],
          hosts: [],
        },
      ).studioVerificationStatus,
    ).toBe('pending');

    expect(
      applyStudioProfileUpdateToUserProfile(
        makeProfile({ studioVerificationStatus: 'rejected' }),
        {
          photoUrl: null,
          name: 'Studio R',
          bio: '',
          address: '',
          primaryNeighborhood: 'Ari',
          lineOfficialAccount: null,
          socialLinks: [],
          teachingCategories: [],
          hosts: [],
        },
      ).studioVerificationStatus,
    ).toBe('rejected');

    const cleared = applyStudioProfileUpdateToUserProfile(
      makeProfile({
        studioVerificationStatus: undefined,
        defaultMeetingPoint: 'Old venue',
        defaultGoogleMapsUrl: 'https://maps.app.goo.gl/old',
        defaultMeetingNote: 'Old note',
        hostContact: '@old',
      }),
      {
        photoUrl: null,
        name: 'Studio U',
        bio: '  ',
        address: '  ',
        primaryNeighborhood: 'Ari',
        lineOfficialAccount: '  ',
        socialLinks: [],
        teachingCategories: [],
        hosts: [],
        defaultGoogleMapsUrl: null,
        defaultMeetingNote: '  ',
        customCategories: [],
      },
    );
    expect(cleared.studioVerificationStatus).toBe('unverified');
    expect(cleared.hostBio).toBeUndefined();
    expect(cleared.defaultMeetingPoint).toBeUndefined();
    expect(cleared.defaultGoogleMapsUrl).toBeUndefined();
    expect(cleared.defaultMeetingNote).toBeUndefined();
    expect(cleared.hostContact).toBeUndefined();
    expect(cleared.customCategories).toBeUndefined();
  });

  it('builds verification notices with /host/verify link when not approved', () => {
    expect(getStudioVerificationNotice('unverified')).toMatchObject({
      title: 'Unverified Studio',
      showVerifyLink: true,
      ctaLabel: 'Verify Studio',
    });
    expect(getStudioVerificationNotice('pending')).toMatchObject({
      title: 'Verification in review',
      showVerifyLink: true,
      ctaLabel: 'View verification status',
    });
    expect(
      getStudioVerificationNotice('rejected', 'Add your studio address.'),
    ).toMatchObject({
      title: 'Verification needs updates',
      description: 'Add your studio address.',
      showVerifyLink: true,
      ctaLabel: 'Resubmit verification',
    });
    expect(getStudioVerificationNotice('approved')).toMatchObject({
      title: 'Verified Studio',
      showVerifyLink: false,
    });
  });
});

describe('studioService onboarding and profile updates', () => {
  it('validates name, bio limit, social links, host bio limit, and Google Maps URL before hitting Supabase', async () => {
    const getSession = vi.fn();
    const mockClient = {
      auth: { getSession },
    } as unknown as SupabaseClient;

    const emptyNameRes = await updateStudioProfile(
      'user-1',
      {
        name: '   ',
        bio: 'Test',
        primaryNeighborhood: 'Ari',
        teachingCategories: ['Craft'],
      },
      { client: mockClient },
    );
    expect(emptyNameRes).toEqual({
      studio: null,
      error: 'Studio name is required.',
    });

    const longBioRes = await updateStudioProfile(
      'user-1',
      {
        name: 'Ari Clay',
        bio: 'x'.repeat(301),
        primaryNeighborhood: 'Ari',
        teachingCategories: ['Craft'],
      },
      { client: mockClient },
    );
    expect(longBioRes).toEqual({
      studio: null,
      error: 'Studio bio must be 300 characters or fewer.',
    });

    const badSocialRes = await updateStudioProfile(
      'user-1',
      {
        name: 'Ari Clay',
        primaryNeighborhood: 'Ari',
        socialLinks: ['not-a-url'],
        teachingCategories: ['Craft'],
      },
      { client: mockClient },
    );
    expect(badSocialRes).toEqual({
      studio: null,
      error:
        'Enter a valid website or social link starting with https:// or http://.',
    });

    const longHostBioRes = await updateStudioProfile(
      'user-1',
      {
        name: 'Ari Clay',
        primaryNeighborhood: 'Ari',
        teachingCategories: ['Craft'],
        hosts: [
          { id: 'owner', name: 'Ploy', bio: 'y'.repeat(301), isOwner: true },
        ],
      },
      { client: mockClient },
    );
    expect(longHostBioRes).toEqual({
      studio: null,
      error: 'Host bio must be 300 characters or fewer.',
    });

    const unsafeMapsRes = await updateStudioProfile(
      'user-1',
      {
        name: 'Ari Clay',
        bio: 'Test',
        primaryNeighborhood: 'Ari',
        defaultGoogleMapsUrl: 'http://maps.google.com/?q=ari',
        teachingCategories: ['Craft'],
      },
      { client: mockClient },
    );
    expect(unsafeMapsRes.studio).toBeNull();
    expect(unsafeMapsRes.error).toMatch(/https:\/\//i);
    expect(getSession).not.toHaveBeenCalled();
  });

  it('persists redesigned studio profile fields without touching verification_status or sending email', async () => {
    const mockEmail = createMockEmailTransport();
    const approvedRow = makeStudioRow({
      photo_url: 'https://cdn.example.com/studio.jpg',
      name: 'Updated Approved Studio',
      bio: 'New bio',
      primary_neighborhood: 'Thonglor',
      default_meeting_point: '12 Soi Thonglor 13, Bangkok',
      social_links: ['https://instagram.com/updated'],
      teaching_categories: ['Food'],
      hosts: [
        {
          id: 'owner',
          name: 'Ploy',
          bio: 'Matcha maker',
          photoUrl: 'https://cdn.example.com/ploy.jpg',
          isOwner: true,
        },
      ],
      verification_status: 'approved',
      verified_at: '2026-12-09T00:00:00Z',
    });

    const updatePayloads: Array<Record<string, unknown>> = [];
    const maybeSingle = vi.fn().mockResolvedValue({
      data: approvedRow,
      error: null,
    });
    const select = vi.fn().mockReturnValue({ maybeSingle });
    const eq = vi.fn().mockReturnValue({ select });
    const update = vi.fn((payload: Record<string, unknown>) => {
      updatePayloads.push(payload);
      return { eq };
    });
    const from = vi.fn().mockReturnValue({ update });
    const getSession = vi.fn().mockResolvedValue({
      data: {
        session: { user: { id: 'user-1', email: 'ploy@example.com' } },
      },
      error: null,
    });
    const rpc = vi.fn().mockResolvedValue({
      data: [
        {
          studio_id: 'studio-1',
          verification_link: null,
          verification_note: null,
          verification_documents: [],
          rejection_note: null,
          host_contact: '@matcha.bkk',
        },
      ],
      error: null,
    });

    const mockClient = {
      auth: { getSession },
      from,
      rpc,
    } as unknown as SupabaseClient;

    const res = await updateStudioProfile(
      'user-1',
      {
        photoUrl: '  https://cdn.example.com/studio.jpg  ',
        name: '  Updated Approved Studio  ',
        bio: '  New bio  ',
        address: '  12 Soi Thonglor 13, Bangkok  ',
        primaryNeighborhood: 'Thonglor',
        lineOfficialAccount: '  @matcha.bkk  ',
        socialLinks: ['  https://instagram.com/updated  ', ''],
        teachingCategories: ['Food', 'Food'],
        hosts: [
          {
            id: 'owner',
            name: '  Ploy  ',
            bio: '  Matcha maker  ',
            photoUrl: '  https://cdn.example.com/ploy.jpg  ',
            isOwner: true,
          },
          {
            id: 'empty',
            name: ' ',
            bio: '',
            photoUrl: '',
            isOwner: false,
          },
        ],
      },
      { client: mockClient, emailTransport: mockEmail.transport },
    );

    expect(res.error).toBeNull();
    expect(res.studio?.verification_status).toBe('approved');
    expect(res.studio?.host_contact).toBe('@matcha.bkk');
    expect(updatePayloads).toEqual([
      {
        photo_url: 'https://cdn.example.com/studio.jpg',
        name: 'Updated Approved Studio',
        bio: 'New bio',
        primary_neighborhood: 'Thonglor',
        default_meeting_point: '12 Soi Thonglor 13, Bangkok',
        host_contact: '@matcha.bkk',
        social_links: ['https://instagram.com/updated'],
        teaching_categories: ['Food'],
        hosts: [
          {
            id: 'owner',
            name: 'Ploy',
            bio: 'Matcha maker',
            photoUrl: 'https://cdn.example.com/ploy.jpg',
            isOwner: true,
          },
        ],
      },
    ]);
    expect(updatePayloads[0]).not.toHaveProperty('verification_status');
    expect(updatePayloads[0]).not.toHaveProperty('custom_categories');
    expect(mockEmail.sentMessages).toHaveLength(0);
  });

  it('keeps backward compatibility for legacy studio default venue, Maps URL, and host_contact fields', async () => {
    const updatedRow = makeStudioRow({
      default_meeting_point: 'Ari Clay Studio, Soi Ari 4',
      default_meeting_note: '2nd floor above the matcha cafe',
      default_google_maps_url: 'https://maps.app.goo.gl/ariclay',
    });

    const updatePayloads: Array<Record<string, unknown>> = [];
    const maybeSingle = vi.fn().mockResolvedValue({
      data: updatedRow,
      error: null,
    });
    const select = vi.fn().mockReturnValue({ maybeSingle });
    const eq = vi.fn().mockReturnValue({ select });
    const update = vi.fn((payload: Record<string, unknown>) => {
      updatePayloads.push(payload);
      return { eq };
    });
    const from = vi.fn().mockReturnValue({ update });
    const getSession = vi.fn().mockResolvedValue({
      data: {
        session: { user: { id: 'user-1', email: 'ploy@example.com' } },
      },
      error: null,
    });
    const rpc = vi.fn().mockResolvedValue({
      data: [
        {
          studio_id: 'studio-1',
          verification_link: null,
          verification_note: null,
          verification_documents: [],
          rejection_note: null,
          host_contact: '@ariclay',
        },
      ],
      error: null,
    });

    const mockClient = {
      auth: { getSession },
      from,
      rpc,
    } as unknown as SupabaseClient;

    const res = await updateStudioProfile(
      'user-1',
      {
        name: 'Ari Clay Collective',
        bio: 'Sunlit stoneware studio.',
        primaryNeighborhood: 'Ari',
        defaultMeetingPoint: '  Ari Clay Studio, Soi Ari 4  ',
        defaultMeetingNote: '  2nd floor above the matcha cafe  ',
        defaultGoogleMapsUrl: '  https://maps.app.goo.gl/ariclay  ',
        hostContact: '  @ariclay  ',
        teachingCategories: ['Craft'],
        customCategories: [],
      },
      { client: mockClient },
    );

    expect(res.error).toBeNull();
    expect(res.studio?.host_contact).toBe('@ariclay');
    expect(updatePayloads).toEqual([
      {
        name: 'Ari Clay Collective',
        bio: 'Sunlit stoneware studio.',
        primary_neighborhood: 'Ari',
        teaching_categories: ['Craft'],
        custom_categories: [],
        default_meeting_point: 'Ari Clay Studio, Soi Ari 4',
        default_meeting_note: '2nd floor above the matcha cafe',
        default_google_maps_url: 'https://maps.app.goo.gl/ariclay',
        host_contact: '@ariclay',
      },
    ]);
  });

  it('submitHostApplication creates an unverified Studio with default_meeting_point and leaves bio clean', async () => {
    const mockEmail = createMockEmailTransport();
    const insertedRow = makeStudioRow({
      bio: '',
      default_meeting_point: '12 Soi Ari 4, Bangkok, 10400',
      verification_status: 'unverified',
    });
    const insertPayloads: Array<Record<string, unknown>> = [];

    const existingMaybeSingle = vi.fn().mockResolvedValue({
      data: null,
      error: null,
    });
    const existingEq = vi.fn().mockReturnValue({
      maybeSingle: existingMaybeSingle,
    });
    const existingSelect = vi.fn().mockReturnValue({ eq: existingEq });

    const insertSingle = vi.fn().mockResolvedValue({
      data: insertedRow,
      error: null,
    });
    const insertSelect = vi.fn().mockReturnValue({ single: insertSingle });
    const insert = vi.fn((payload: Record<string, unknown>) => {
      insertPayloads.push(payload);
      return { select: insertSelect };
    });

    const from = vi.fn().mockReturnValue({
      select: existingSelect,
      insert,
    });
    const getSession = vi.fn().mockResolvedValue({
      data: {
        session: { user: { id: 'user-1', email: 'ploy@example.com' } },
      },
      error: null,
    });

    const mockClient = {
      auth: { getSession },
      from,
      rpc: vi.fn().mockResolvedValue({ data: [], error: null }),
    } as unknown as SupabaseClient;

    const res = await submitHostApplication(
      'user-1',
      {
        name: 'Ari Clay Collective',
        primaryNeighborhood: 'Ari',
        defaultMeetingPoint: '12 Soi Ari 4, Bangkok, 10400',
        teachingCategories: ['Craft'],
        customCategories: ['Wheel Throwing'],
      },
      { client: mockClient, emailTransport: mockEmail.transport },
    );

    expect(res.error).toBeNull();
    expect(res.isUpdate).toBe(false);
    expect(res.studio?.verification_status).toBe('unverified');
    expect(res.notification).toEqual({ sent: false, mode: 'skipped' });
    expect(insertPayloads[0]).toMatchObject({
      owner_id: 'user-1',
      name: 'Ari Clay Collective',
      bio: '',
      default_meeting_point: '12 Soi Ari 4, Bangkok, 10400',
      verification_status: 'unverified',
    });
    expect(mockEmail.sentMessages).toHaveLength(0);
  });

  it('submitHostApplication preserves existing bio when updating without bio', async () => {
    const updatedRow = makeStudioRow({
      bio: 'Existing bio stays intact',
      default_meeting_point: '12 Soi Ari 4, Bangkok, 10400',
    });
    const updatePayloads: Array<Record<string, unknown>> = [];

    const existingMaybeSingle = vi.fn().mockResolvedValue({
      data: { id: 'studio-1' },
      error: null,
    });
    const existingEq = vi.fn().mockReturnValue({
      maybeSingle: existingMaybeSingle,
    });
    const existingSelect = vi.fn().mockReturnValue({ eq: existingEq });

    const updateSingle = vi.fn().mockResolvedValue({
      data: updatedRow,
      error: null,
    });
    const updateSelect = vi.fn().mockReturnValue({ single: updateSingle });
    const updateEq = vi.fn().mockReturnValue({ select: updateSelect });
    const update = vi.fn((payload: Record<string, unknown>) => {
      updatePayloads.push(payload);
      return { eq: updateEq };
    });

    const from = vi.fn().mockReturnValue({
      select: existingSelect,
      update,
    });
    const getSession = vi.fn().mockResolvedValue({
      data: {
        session: { user: { id: 'user-1', email: 'ploy@example.com' } },
      },
      error: null,
    });

    const mockClient = {
      auth: { getSession },
      from,
      rpc: vi.fn().mockResolvedValue({ data: [], error: null }),
    } as unknown as SupabaseClient;

    const res = await submitHostApplication(
      'user-1',
      {
        name: 'Ari Clay Collective',
        primaryNeighborhood: 'Ari',
        defaultMeetingPoint: '12 Soi Ari 4, Bangkok, 10400',
        teachingCategories: ['Craft'],
      },
      { client: mockClient },
    );

    expect(res.error).toBeNull();
    expect(res.isUpdate).toBe(true);
    expect(updatePayloads[0]).not.toHaveProperty('bio');
    expect(updatePayloads[0]).toMatchObject({
      default_meeting_point: '12 Soi Ari 4, Bangkok, 10400',
    });
  });
});

describe('goooodstuff_poc_v1 studio defaults backward compatibility', () => {
  let store: Map<string, string>;

  beforeEach(() => {
    store = new Map();
    vi.stubGlobal('window', {
      localStorage: {
        getItem: (key: string) => store.get(key) ?? null,
        setItem: (key: string, value: string) => store.set(key, value),
        removeItem: (key: string) => store.delete(key),
        clear: () => store.clear(),
      },
    });
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('loads legacy goooodstuff_poc_v1 profiles without new studio default fields', () => {
    store.set(
      STORAGE_KEY,
      JSON.stringify({
        profile: {
          name: 'Ploy',
          role: 'host',
          studioName: 'Ari Clay',
          hostBio: 'Small-group pottery',
          savedAreas: ['Ari'],
          interests: ['Craft'],
          onboardingCompleted: true,
        },
        bookings: [],
        savedSlugs: [],
        hostWorkshops: [],
      }),
    );

    const state = loadInitialState();
    expect(state.profile.studioName).toBe('Ari Clay');
    expect(state.profile.hostBio).toBe('Small-group pottery');
    expect(state.profile.defaultMeetingPoint).toBeUndefined();
    expect(state.profile.defaultMeetingNote).toBeUndefined();
    expect(state.profile.defaultGoogleMapsUrl).toBeUndefined();
    expect(state.profile.hostContact).toBeUndefined();
  });

  it('loads valid studio default fields and drops unsafe URLs from goooodstuff_poc_v1', () => {
    store.set(
      STORAGE_KEY,
      JSON.stringify({
        profile: {
          name: 'Ploy',
          role: 'host',
          studioName: 'Ari Clay',
          defaultMeetingPoint: '  Soi Ari 4  ',
          defaultMeetingNote: '  2nd floor  ',
          defaultGoogleMapsUrl: '  https://maps.app.goo.gl/ariclay  ',
          hostContact: '  @ariclay  ',
        },
      }),
    );

    const valid = loadInitialState();
    expect(valid.profile.defaultMeetingPoint).toBe('Soi Ari 4');
    expect(valid.profile.defaultMeetingNote).toBe('2nd floor');
    expect(valid.profile.defaultGoogleMapsUrl).toBe(
      'https://maps.app.goo.gl/ariclay',
    );
    expect(valid.profile.hostContact).toBe('@ariclay');

    store.set(
      STORAGE_KEY,
      JSON.stringify({
        profile: {
          name: 'Ploy',
          role: 'host',
          defaultGoogleMapsUrl: 'http://maps.example.com/insecure',
        },
      }),
    );

    const unsafe = loadInitialState();
    expect(unsafe.profile.defaultGoogleMapsUrl).toBeUndefined();
  });
});
