import { describe, expect, it } from 'vitest';
import type { ProfileRow, StudioRow } from '../../src/lib/supabase';
import type { UserProfile } from '../../src/types';
import { buildStudioSummary } from '../../src/utils/studioApplicationDisplay';

const profile: UserProfile = {
  name: 'Mali',
  tagline: '',
  email: 'mali@example.com',
  phone: '',
  interests: [],
  savedAreas: [],
  onboardingCompleted: true,
};

const studio = {
  id: 's1',
  name: 'Clay House',
  bio: 'Hand-built pottery',
  primary_neighborhood: 'Ari',
  teaching_categories: ['Arts & Crafts'],
  custom_categories: ['Raku'],
  verification_status: 'approved',
  verification_link: 'https://example.com',
  verification_note: 'note',
  rejection_note: null,
  verified_at: '2026-01-02T00:00:00Z',
} as unknown as StudioRow;

describe('buildStudioSummary (live Studio)', () => {
  it('returns null without a Studio', () => {
    expect(
      buildStudioSummary({
        isSupabaseConfigured: true,
        activeStudio: null,
        dbProfile: null,
        hasLocalStudio: true,
        profile,
      }),
    ).toBeNull();
  });

  it('maps the Studio row and trims the profile contact', () => {
    expect(
      buildStudioSummary({
        isSupabaseConfigured: true,
        activeStudio: studio,
        dbProfile: {
          contact_phone_or_line: '  081-234-5678 ',
        } as unknown as ProfileRow,
        hasLocalStudio: false,
        profile,
      }),
    ).toEqual({
      name: 'Clay House',
      neighborhood: 'Ari',
      bio: 'Hand-built pottery',
      teachingCategories: ['Arts & Crafts'],
      customCategories: ['Raku'],
      status: 'approved',
      verificationLink: 'https://example.com',
      verificationNote: 'note',
      rejectionNote: null,
      verifiedAt: '2026-01-02T00:00:00Z',
      contact: '081-234-5678',
    });
  });

  it('falls back to Bangkok and empty values', () => {
    const summary = buildStudioSummary({
      isSupabaseConfigured: true,
      activeStudio: {
        ...studio,
        primary_neighborhood: '',
        bio: null,
        teaching_categories: null,
        custom_categories: null,
        verification_link: null,
        verified_at: null,
      } as unknown as StudioRow,
      dbProfile: null,
      hasLocalStudio: false,
      profile,
    });
    expect(summary).toMatchObject({
      neighborhood: 'Bangkok',
      bio: '',
      teachingCategories: [],
      customCategories: [],
      verificationLink: null,
      verifiedAt: null,
      contact: '',
    });
  });
});

describe('buildStudioSummary (local profile)', () => {
  it('returns null without a local Studio', () => {
    expect(
      buildStudioSummary({
        isSupabaseConfigured: false,
        activeStudio: studio,
        dbProfile: null,
        hasLocalStudio: false,
        profile,
      }),
    ).toBeNull();
  });

  it('defaults the name, area and status', () => {
    expect(
      buildStudioSummary({
        isSupabaseConfigured: false,
        activeStudio: null,
        dbProfile: null,
        hasLocalStudio: true,
        profile,
      }),
    ).toEqual({
      name: "Mali's Studio",
      neighborhood: 'Bangkok',
      bio: '',
      teachingCategories: [],
      customCategories: [],
      status: 'unverified',
      verificationLink: null,
      verificationNote: null,
      rejectionNote: null,
      verifiedAt: null,
      contact: '',
    });
  });

  it('reads the local profile fields and drops an email contact', () => {
    const local: UserProfile = {
      ...profile,
      studioName: '  Loom  ',
      savedAreas: [' Thonglor '],
      hostBio: ' Weaving ',
      interests: ['Arts & Crafts'],
      customCategories: ['Ikat'],
      studioVerificationStatus: 'rejected',
      studioVerificationLink: 'https://loom.test',
      studioVerificationNote: 'n',
      studioRejectionNote: 'bad link',
      contact: '@loom',
    };
    const base = {
      isSupabaseConfigured: false,
      activeStudio: null,
      dbProfile: null,
      hasLocalStudio: true,
    };
    expect(buildStudioSummary({ ...base, profile: local })).toEqual({
      name: 'Loom',
      neighborhood: 'Thonglor',
      bio: 'Weaving',
      teachingCategories: ['Arts & Crafts'],
      customCategories: ['Ikat'],
      status: 'rejected',
      verificationLink: 'https://loom.test',
      verificationNote: 'n',
      rejectionNote: 'bad link',
      verifiedAt: null,
      contact: '@loom',
    });
    expect(
      buildStudioSummary({
        ...base,
        profile: { ...local, contact: 'a@b.co' },
      })?.contact,
    ).toBe('');
  });
});
