import { describe, expect, it, vi } from 'vitest';
import type { SupabaseClient } from '@supabase/supabase-js';
import { createMockEmailTransport } from '../../src/lib/emailTransport';
import type { StudioRow } from '../../src/lib/supabase';
import {
  submitHostApplication,
  updateStudioProfile,
} from '../../src/services/studioService';
import type { UserProfile } from '../../src/types';
import {
  applyStudioProfileUpdateToUserProfile,
  buildInitialStudioProfileForm,
  getStudioVerificationNotice,
  hasHostStudioProfile,
  normalizeStudioProfileInput,
  validateStudioProfileForm,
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
    });
    const studio = makeStudioRow({
      name: '  Ari Clay Studio  ',
      bio: '  Handbuilt ceramics  ',
      primary_neighborhood: 'Sathorn',
      teaching_categories: ['Craft', 'InvalidCat', 'Craft'],
      custom_categories: ['Stoneware', 'Kiln'],
    });

    expect(buildInitialStudioProfileForm(profile, studio)).toEqual({
      name: 'Ari Clay Studio',
      bio: 'Handbuilt ceramics',
      primaryNeighborhood: 'Sathorn',
      teachingCategories: ['Craft'],
      customCategoriesText: 'Stoneware, Kiln',
    });
  });

  it('falls back to UserProfile in localStorage mode', () => {
    const profile = makeProfile({
      studioName: 'Matcha Lab',
      hostBio: undefined,
      savedAreas: [],
      interests: ['Food'],
      customCategories: undefined,
    });

    expect(buildInitialStudioProfileForm(profile, null)).toEqual({
      name: 'Matcha Lab',
      bio: '',
      primaryNeighborhood: 'Ari',
      teachingCategories: ['Food'],
      customCategoriesText: '',
    });
  });

  it('validates non-empty studio name and primary neighborhood', () => {
    expect(
      validateStudioProfileForm({
        name: '   ',
        bio: '',
        primaryNeighborhood: '  ',
        teachingCategories: [],
        customCategoriesText: '',
      }),
    ).toEqual({
      name: 'Studio name is required.',
      primaryNeighborhood: 'Select or enter your Studio neighborhood.',
    });

    expect(
      validateStudioProfileForm({
        name: 'Ari Clay',
        bio: '',
        primaryNeighborhood: 'Ari',
        teachingCategories: ['Craft'],
        customCategoriesText: '',
      }),
    ).toEqual({});
  });

  it('normalizes form input and deduplicates categories', () => {
    expect(
      normalizeStudioProfileInput({
        name: '  Ari Clay  ',
        bio: '  Cozy studio  ',
        primaryNeighborhood: '  Thonglor  ',
        teachingCategories: ['Craft', 'Craft', 'Food'],
        customCategoriesText: 'Glazing, glazing, Wheel Throwing,  ',
      }),
    ).toEqual({
      name: 'Ari Clay',
      bio: 'Cozy studio',
      primaryNeighborhood: 'Thonglor',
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
      teachingCategories: ['Craft', 'Culture'],
      customCategories: ['Porcelain'],
    });

    expect(updated.studioVerificationStatus).toBe('approved');
    expect(updated.studioName).toBe('Ari Clay Atelier');
    expect(updated.hostBio).toBe('Updated studio bio');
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
          teachingCategories: [],
          customCategories: [],
        },
      ).studioVerificationStatus,
    ).toBe('rejected');

    const cleared = applyStudioProfileUpdateToUserProfile(
      makeProfile({ studioVerificationStatus: undefined }),
      {
        name: 'Studio U',
        bio: '  ',
        primaryNeighborhood: 'Ari',
        teachingCategories: [],
        customCategories: [],
      },
    );
    expect(cleared.studioVerificationStatus).toBe('unverified');
    expect(cleared.hostBio).toBeUndefined();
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
  it('validates non-empty name before hitting Supabase in updateStudioProfile', async () => {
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

  it('submitHostApplication creates an unverified Studio without sending notification emails', async () => {
    const mockEmail = createMockEmailTransport();
    const insertedRow = makeStudioRow({ verification_status: 'unverified' });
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
        bio: 'Wheel throwing',
        primaryNeighborhood: 'Ari',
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
      verification_status: 'unverified',
    });
    expect(mockEmail.sentMessages).toHaveLength(0);
  });
});
