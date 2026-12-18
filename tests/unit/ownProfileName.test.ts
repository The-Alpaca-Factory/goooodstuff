import { describe, expect, it } from 'vitest';
import { DEFAULT_PROFILE } from '../../src/store/persistedState';
import { ownProfileName } from '../../src/utils/ownProfileName';

describe('ownProfileName', () => {
  it('never returns the placeholder name', () => {
    expect(ownProfileName(DEFAULT_PROFILE, 'u1')).toBe('');
    expect(ownProfileName(DEFAULT_PROFILE, undefined)).toBe('');
  });
  it('never returns the name of another User', () => {
    expect(ownProfileName({ id: 'u2', name: 'Other' }, 'u1')).toBe('');
  });
  it('returns the name of the signed-in User', () => {
    expect(ownProfileName({ id: 'u1', name: ' Nok ' }, 'u1')).toBe('Nok');
  });
});
