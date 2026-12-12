import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { SupabaseClient } from '@supabase/supabase-js';
import { createMockEmailTransport } from '../../src/lib/emailTransport';
import type { StudioRow } from '../../src/lib/supabase';
import {
  submitHostApplication,
  updateStudioProfile,
} from '../../src/services/studioService';
import { loadInitialState, STORAGE_KEY } from '../../src/store/persistedState';
import type { UserProfile } from '../../src/types';
import {
  applyStudioProfileUpdateToUserProfile,
  buildInitialStudioProfileForm,
  getSafeGoogleMapsUrl,
  getStudioVerificationNotice,
  hasHostStudioProfile,
  normalizeStudioProfileInput,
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
    name: 'Ari Clay',
    bio: '',
    primaryNeighborhood: 'Ari',
    defaultMeetingPoint: '',
    defaultGoogleMapsUrl: '',
    defaultMeetingNote: '',
    defaultPromptPayQr: null,
    hostContact: '',
    teachingCategories: [],
    customCategoriesText: '',
    ...overrides,
  };
}

function makeStudioRow(overrides: Partial<StudioRow> = {}): StudioRow {
  return {
    id: 'studio-1',
    owner_id: 'user-1',
    name: 'Ari Clay Collective',
    bio: 'Sunlit stoneware studio in Ari.',
    primary_neighborhood: 'Ari',
    teaching_categories: ['Craft', 'Culture'],
    custom_categories: ['Wheel Throwing', 'Glazing'],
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
    created_at: '2026-12-10T00:00:00Z',
    updated_at: '2026-12-10T00:00:00Z',
    ...overrides,
  };
}

describe('studioProfile helpers', () => {
  it('builds initial form values from studio when present', () => {
    const profile = makeProfile({
      studioName: 'Old Local Name',
      savedAreas: ['Thonglor'],
      defaultMeetingPoint: 'Old local venue',
      defaultGoogleMapsUrl: 'https://maps.app.goo.gl/old',
      hostContact: '@oldlocal',
    });
    const studio = makeStudioRow({
      name: '  Ari Clay Studio  ',
      bio: '  Handbuilt ceramics  ',
      primary_neighborhood: 'Sathorn',
      default_meeting_point: '  Ari Clay Studio, Soi Ari 4  ',
      default_google_maps_url: '  https://maps.app.goo.gl/ariclay  ',
      default_meeting_note: '  2nd floor above matcha cafe  ',
      default_promptpay_qr_url: 'https://cdn.example.com/qr.png',
      default_promptpay_account_name: 'Ari Clay Co.',
      default_promptpay_id: '081-234-5678',
      host_contact: '  @ariclay  ',
      teaching_categories: ['Craft', 'InvalidCat', 'Craft'],
      custom_categories: ['Stoneware', 'Kiln'],
    });

    expect(buildInitialStudioProfileForm(profile, studio)).toEqual({
      name: 'Ari Clay Studio',
      bio: 'Handbuilt ceramics',
      primaryNeighborhood: 'Sathorn',
      defaultMeetingPoint: 'Ari Clay Studio, Soi Ari 4',
      defaultGoogleMapsUrl: 'https://maps.app.goo.gl/ariclay',
      defaultMeetingNote: '2nd floor above matcha cafe',
      defaultPromptPayQr: {
        qrImageUrl: 'https://cdn.example.com/qr.png',
        accountName: 'Ari Clay Co.',
        promptPayId: '081-234-5678',
      },
      hostContact: '@ariclay',
      teachingCategories: ['Craft'],
      customCategoriesText: 'Stoneware, Kiln',
    });
  });

  it('falls back to UserProfile in localStorage mode', () => {
    const profile = makeProfile({
      studioName: 'Matcha Lab',
      hostBio: undefined,
      savedAreas: [],
      defaultMeetingPoint: 'Soi Thonglor 13',
      defaultGoogleMapsUrl: 'https://maps.app.goo.gl/matcha',
      defaultMeetingNote: 'Ring green bell',
      defaultPromptPayQr: {
        qrImageUrl: 'data:image/png;base64,iVBORw0KGgo=',
        accountName: 'Matcha Lab',
      },
      hostContact: '089-111-2233',
      interests: ['Food'],
      customCategories: undefined,
    });

    expect(buildInitialStudioProfileForm(profile, null)).toEqual({
      name: 'Matcha Lab',
      bio: '',
      primaryNeighborhood: 'Ari',
      defaultMeetingPoint: 'Soi Thonglor 13',
      defaultGoogleMapsUrl: 'https://maps.app.goo.gl/matcha',
      defaultMeetingNote: 'Ring green bell',
      defaultPromptPayQr: {
        qrImageUrl: 'data:image/png;base64,iVBORw0KGgo=',
        accountName: 'Matcha Lab',
      },
      hostContact: '089-111-2233',
      teachingCategories: ['Food'],
      customCategoriesText: '',
    });
  });

  it('validates non-empty studio name, primary neighborhood, and safe https:// Google Maps URLs', () => {
    expect(
      validateStudioProfileForm(
        makeFormValues({
          name: '   ',
          primaryNeighborhood: '  ',
          defaultGoogleMapsUrl: 'http://maps.google.com/?q=ari',
        }),
      ),
    ).toEqual({
      name: 'Studio name is required.',
      primaryNeighborhood: 'Select or enter your Studio neighborhood.',
      defaultGoogleMapsUrl:
        'Enter a valid https:// Google Maps link (e.g. https://maps.app.goo.gl/...).',
    });

    expect(
      validateStudioProfileForm(
        makeFormValues({
          defaultGoogleMapsUrl: 'javascript:alert(1)',
        }),
      ).defaultGoogleMapsUrl,
    ).toBeTruthy();

    expect(
      validateStudioProfileForm(
        makeFormValues({
          defaultGoogleMapsUrl: 'https://maps.app.goo.gl/invalid space',
        }),
      ).defaultGoogleMapsUrl,
    ).toBeTruthy();

    expect(
      validateStudioProfileForm(
        makeFormValues({
          name: 'Ari Clay',
          primaryNeighborhood: 'Ari',
          defaultGoogleMapsUrl: 'https://maps.app.goo.gl/ari123',
          teachingCategories: ['Craft'],
        }),
      ),
    ).toEqual({});
  });

  it('rejects unsafe QR image URLs and accepts https/data URLs', () => {
    expect(
      validateStudioProfileForm(
        makeFormValues({
          defaultPromptPayQr: { qrImageUrl: 'javascript:alert(1)' },
        }),
      ).defaultPromptPayQr,
    ).toBe('Upload a valid PromptPay QR image.');

    expect(
      validateStudioProfileForm(
        makeFormValues({
          defaultPromptPayQr: { qrImageUrl: 'https://cdn.example.com/qr.png' },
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

  it('normalizes form input, trims defaults, and deduplicates categories', () => {
    expect(
      normalizeStudioProfileInput(
        makeFormValues({
          name: '  Ari Clay  ',
          bio: '  Cozy studio  ',
          primaryNeighborhood: '  Thonglor  ',
          defaultMeetingPoint: '  Ari Clay Studio, Soi Ari 4  ',
          defaultGoogleMapsUrl: '  https://maps.app.goo.gl/ari  ',
          defaultMeetingNote: '  Ring green gate  ',
          defaultPromptPayQr: {
            qrImageUrl: ' https://cdn.example.com/qr.png ',
            accountName: ' Ari Clay ',
            promptPayId: '  ',
          },
          hostContact: '  @ariclay  ',
          teachingCategories: ['Craft', 'Craft', 'Food'],
          customCategoriesText: 'Glazing, glazing, Wheel Throwing,  ',
        }),
      ),
    ).toEqual({
      name: 'Ari Clay',
      bio: 'Cozy studio',
      primaryNeighborhood: 'Thonglor',
      defaultMeetingPoint: 'Ari Clay Studio, Soi Ari 4',
      defaultGoogleMapsUrl: 'https://maps.app.goo.gl/ari',
      defaultMeetingNote: 'Ring green gate',
      defaultPromptPayQr: {
        qrImageUrl: 'https://cdn.example.com/qr.png',
        accountName: 'Ari Clay',
      },
      hostContact: '@ariclay',
      teachingCategories: ['Craft', 'Food'],
      customCategories: ['Glazing', 'Wheel Throwing'],
    });
  });

  it('updates UserProfile while preserving approved verification status', () => {
    const approvedProfile = makeProfile({
      studioVerificationStatus: 'approved',
    });

    const updated = applyStudioProfileUpdateToUserProfile(approvedProfile, {
      name: 'Ari Clay Atelier',
      bio: 'Updated studio bio',
      primaryNeighborhood: 'Phrom Phong',
      defaultMeetingPoint: 'Sukhumvit Soi 39',
      defaultGoogleMapsUrl: 'https://maps.app.goo.gl/soi39',
      defaultMeetingNote: 'Ring intercom 2B',
      defaultPromptPayQr: {
        qrImageUrl: 'data:image/png;base64,iVBORw0KGgo=',
        accountName: 'Ari Clay Atelier',
        promptPayId: '081-234-5678',
      },
      hostContact: '@ariclay.bkk',
      teachingCategories: ['Craft', 'Culture'],
      customCategories: ['Porcelain'],
    });

    expect(updated.studioVerificationStatus).toBe('approved');
    expect(updated.studioName).toBe('Ari Clay Atelier');
    expect(updated.hostBio).toBe('Updated studio bio');
    expect(updated.defaultMeetingPoint).toBe('Sukhumvit Soi 39');
    expect(updated.defaultGoogleMapsUrl).toBe('https://maps.app.goo.gl/soi39');
    expect(updated.defaultMeetingNote).toBe('Ring intercom 2B');
    expect(updated.defaultPromptPayQr).toEqual({
      qrImageUrl: 'data:image/png;base64,iVBORw0KGgo=',
      accountName: 'Ari Clay Atelier',
      promptPayId: '081-234-5678',
    });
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
          name: 'Studio P',
          bio: '',
          primaryNeighborhood: 'Ari',
          defaultMeetingPoint: '',
          defaultGoogleMapsUrl: null,
          defaultMeetingNote: '',
          defaultPromptPayQr: null,
          hostContact: null,
          teachingCategories: [],
          customCategories: [],
        },
      ).studioVerificationStatus,
    ).toBe('pending');

    expect(
      applyStudioProfileUpdateToUserProfile(
        makeProfile({ studioVerificationStatus: 'rejected' }),
        {
          name: 'Studio R',
          bio: '',
          primaryNeighborhood: 'Ari',
          defaultMeetingPoint: '',
          defaultGoogleMapsUrl: null,
          defaultMeetingNote: '',
          defaultPromptPayQr: null,
          hostContact: null,
          teachingCategories: [],
          customCategories: [],
        },
      ).studioVerificationStatus,
    ).toBe('rejected');

    const cleared = applyStudioProfileUpdateToUserProfile(
      makeProfile({
        studioVerificationStatus: undefined,
        defaultMeetingPoint: 'Old venue',
        defaultGoogleMapsUrl: 'https://maps.app.goo.gl/old',
        defaultMeetingNote: 'Old note',
        defaultPromptPayQr: { qrImageUrl: 'https://cdn.example.com/old.png' },
        hostContact: '@old',
      }),
      {
        name: 'Studio U',
        bio: '  ',
        primaryNeighborhood: 'Ari',
        defaultMeetingPoint: '  ',
        defaultGoogleMapsUrl: null,
        defaultMeetingNote: '  ',
        defaultPromptPayQr: null,
        hostContact: '  ',
        teachingCategories: [],
        customCategories: [],
      },
    );
    expect(cleared.studioVerificationStatus).toBe('unverified');
    expect(cleared.hostBio).toBeUndefined();
    expect(cleared.defaultMeetingPoint).toBeUndefined();
    expect(cleared.defaultGoogleMapsUrl).toBeUndefined();
    expect(cleared.defaultMeetingNote).toBeUndefined();
    expect(cleared.defaultPromptPayQr).toBeUndefined();
    expect(cleared.hostContact).toBeUndefined();
    expect(cleared.customCategories).toBeUndefined();
  });

  it('checks studio presence in both Supabase and localStorage modes', () => {
    const guestProfile = makeProfile({ role: 'guest', studioName: undefined });
    const hostProfile = makeProfile({ role: 'host', studioName: 'Ari Clay' });

    expect(hasHostStudioProfile(true, hostProfile, null)).toBe(false);
    expect(hasHostStudioProfile(true, guestProfile, makeStudioRow())).toBe(
      true,
    );
    expect(hasHostStudioProfile(false, guestProfile, null)).toBe(false);
    expect(hasHostStudioProfile(false, hostProfile, null)).toBe(true);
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
  it('validates non-empty name and safe Google Maps URL before hitting Supabase in updateStudioProfile', async () => {
    const getSession = vi.fn();
    const mockClient = {
      auth: { getSession },
    } as unknown as SupabaseClient;

    const res = await updateStudioProfile(
      {
        name: '   ',
        bio: 'Test',
        primaryNeighborhood: 'Ari',
        teachingCategories: ['Craft'],
      },
      { client: mockClient },
    );

    expect(res).toEqual({ studio: null, error: 'Studio name is required.' });
    expect(getSession).not.toHaveBeenCalled();

    const unsafeMapsRes = await updateStudioProfile(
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

  it('updates studio profile without resetting approved status or sending email', async () => {
    const mockEmail = createMockEmailTransport();
    const approvedRow = makeStudioRow({
      name: 'Updated Approved Studio',
      bio: 'New bio',
      primary_neighborhood: 'Thonglor',
      teaching_categories: ['Food'],
      custom_categories: ['Matcha'],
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

    const mockClient = {
      auth: { getSession },
      from,
      rpc: vi.fn().mockResolvedValue({ data: [], error: null }),
    } as unknown as SupabaseClient;

    const res = await updateStudioProfile(
      {
        name: '  Updated Approved Studio  ',
        bio: '  New bio  ',
        primaryNeighborhood: 'Thonglor',
        teachingCategories: ['Food', 'Food'],
        customCategories: ['Matcha', ' matcha '],
      },
      { client: mockClient, emailTransport: mockEmail.transport },
    );

    expect(res.error).toBeNull();
    expect(res.studio?.verification_status).toBe('approved');
    expect(updatePayloads).toEqual([
      {
        name: 'Updated Approved Studio',
        bio: 'New bio',
        primary_neighborhood: 'Thonglor',
        teaching_categories: ['Food'],
        custom_categories: ['Matcha'],
      },
    ]);
    expect(mockEmail.sentMessages).toHaveLength(0);
  });

  it('updates studio default venue, Google Maps URL, PromptPay QR, and private host_contact', async () => {
    const updatedRow = makeStudioRow({
      default_meeting_point: 'Ari Clay Studio, Soi Ari 4',
      default_meeting_note: '2nd floor above the matcha cafe',
      default_google_maps_url: 'https://maps.app.goo.gl/ariclay',
      default_promptpay_qr_url: 'https://cdn.example.com/promptpay/studio.png',
      default_promptpay_account_name: 'Ari Clay Co.',
      default_promptpay_id: '081-234-5678',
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
      {
        name: 'Ari Clay Collective',
        bio: 'Sunlit stoneware studio.',
        primaryNeighborhood: 'Ari',
        defaultMeetingPoint: '  Ari Clay Studio, Soi Ari 4  ',
        defaultMeetingNote: '  2nd floor above the matcha cafe  ',
        defaultGoogleMapsUrl: '  https://maps.app.goo.gl/ariclay  ',
        defaultPromptPayQr: {
          qrImageUrl: 'https://cdn.example.com/promptpay/studio.png',
          accountName: '  Ari Clay Co.  ',
          promptPayId: '  081-234-5678  ',
        },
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
        default_promptpay_qr_url:
          'https://cdn.example.com/promptpay/studio.png',
        default_promptpay_account_name: 'Ari Clay Co.',
        default_promptpay_id: '081-234-5678',
        host_contact: '@ariclay',
      },
    ]);
  });

  it('uploads data URL PromptPay QR to promptpay-qrs bucket on updateStudioProfile', async () => {
    const upload = vi.fn().mockResolvedValue({ error: null });
    const getPublicUrl = vi.fn().mockReturnValue({
      data: {
        publicUrl: 'https://cdn.example.com/promptpay-qrs/user-1/qr.png',
      },
    });
    const storageFrom = vi.fn().mockReturnValue({ upload, getPublicUrl });

    const updatePayloads: Array<Record<string, unknown>> = [];
    const maybeSingle = vi.fn().mockResolvedValue({
      data: makeStudioRow({
        default_promptpay_qr_url:
          'https://cdn.example.com/promptpay-qrs/user-1/qr.png',
      }),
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

    const mockClient = {
      auth: { getSession },
      from,
      storage: { from: storageFrom },
      rpc: vi.fn().mockResolvedValue({ data: [], error: null }),
    } as unknown as SupabaseClient;

    const res = await updateStudioProfile(
      {
        name: 'Ari Clay Collective',
        bio: '',
        primaryNeighborhood: 'Ari',
        defaultPromptPayQr: {
          qrImageUrl:
            'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==',
          accountName: 'Ari Clay',
        },
        teachingCategories: ['Craft'],
      },
      { client: mockClient },
    );

    expect(res.error).toBeNull();
    expect(storageFrom).toHaveBeenCalledWith('promptpay-qrs');
    expect(upload).toHaveBeenCalledTimes(1);
    expect(updatePayloads[0]).toMatchObject({
      default_promptpay_qr_url:
        'https://cdn.example.com/promptpay-qrs/user-1/qr.png',
      default_promptpay_account_name: 'Ari Clay',
      default_promptpay_id: null,
    });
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
    expect(state.profile.defaultPromptPayQr).toBeUndefined();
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
          defaultPromptPayQr: {
            qrImageUrl: 'https://cdn.example.com/qr.png',
            accountName: '  Ari Clay  ',
            promptPayId: '  081-234-5678  ',
          },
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
    expect(valid.profile.defaultPromptPayQr).toEqual({
      qrImageUrl: 'https://cdn.example.com/qr.png',
      accountName: 'Ari Clay',
      promptPayId: '081-234-5678',
    });
    expect(valid.profile.hostContact).toBe('@ariclay');

    store.set(
      STORAGE_KEY,
      JSON.stringify({
        profile: {
          name: 'Ploy',
          role: 'host',
          defaultGoogleMapsUrl: 'http://maps.example.com/insecure',
          defaultPromptPayQr: {
            qrImageUrl: 'javascript:alert(1)',
          },
        },
      }),
    );

    const unsafe = loadInitialState();
    expect(unsafe.profile.defaultGoogleMapsUrl).toBeUndefined();
    expect(unsafe.profile.defaultPromptPayQr).toBeUndefined();
  });
});
