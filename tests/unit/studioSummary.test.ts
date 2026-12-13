import { describe, expect, it } from 'vitest';
import type { ProfileRow, StudioRow } from '../../src/lib/supabase';
import { buildStudioSummary } from '../../src/utils/studioApplicationDisplay';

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

describe('buildStudioSummary', () => {
  it('returns null without a Studio', () => {
    expect(
      buildStudioSummary({
        activeStudio: null,
        dbProfile: null,
      }),
    ).toBeNull();
  });

  it('maps the Studio row and trims the profile contact', () => {
    expect(
      buildStudioSummary({
        activeStudio: studio,
        dbProfile: {
          contact_phone_or_line: '  081-234-5678 ',
        } as unknown as ProfileRow,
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
