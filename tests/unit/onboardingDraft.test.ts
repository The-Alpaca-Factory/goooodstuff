import { describe, expect, it } from 'vitest';
import { readOnboardingDraft } from '../../src/utils/onboardingDraft';

describe('readOnboardingDraft', () => {
  it('returns null for missing or empty state', () => {
    expect(readOnboardingDraft(null)).toBeNull();
    expect(readOnboardingDraft(undefined)).toBeNull();
    expect(readOnboardingDraft('mint')).toBeNull();
    expect(readOnboardingDraft({})).toBeNull();
  });

  it('extracts name, email, and valid step from router state', () => {
    expect(
      readOnboardingDraft({
        name: 'Mint',
        email: 'mint@example.com',
        step: 'role',
      }),
    ).toEqual({
      name: 'Mint',
      email: 'mint@example.com',
      step: 'role',
    });
  });

  it('ignores non-string fields and invalid step values', () => {
    expect(
      readOnboardingDraft({
        name: 'Mint',
        email: 123,
        step: 'unknown',
      }),
    ).toEqual({
      name: 'Mint',
      email: '',
    });
  });
});

describe('readOnboardingDraft owner', () => {
  it('reads the User who typed the draft', () => {
    expect(readOnboardingDraft({ name: 'Mint', userId: 'u1' })).toEqual({
      name: 'Mint',
      email: '',
      userId: 'u1',
    });
  });
});
