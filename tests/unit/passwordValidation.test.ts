import { describe, expect, it } from 'vitest';
import {
  evaluatePasswordRules,
  passwordsMatch,
} from '../../src/utils/passwordValidation';

describe('evaluatePasswordRules', () => {
  it('marks all rules false for empty password', () => {
    expect(evaluatePasswordRules('')).toEqual({
      minLength: false,
      hasUpperAndLower: false,
      hasNumber: false,
      isValid: false,
    });
  });

  it('tracks each requirement independently', () => {
    expect(evaluatePasswordRules('abcdefgh')).toEqual({
      minLength: true,
      hasUpperAndLower: false,
      hasNumber: false,
      isValid: false,
    });
    expect(evaluatePasswordRules('Abcdefgh')).toEqual({
      minLength: true,
      hasUpperAndLower: true,
      hasNumber: false,
      isValid: false,
    });
    expect(evaluatePasswordRules('Abc1')).toEqual({
      minLength: false,
      hasUpperAndLower: true,
      hasNumber: true,
      isValid: false,
    });
  });

  it('returns valid when all three rules are satisfied', () => {
    expect(evaluatePasswordRules('Goodstuff1')).toEqual({
      minLength: true,
      hasUpperAndLower: true,
      hasNumber: true,
      isValid: true,
    });
  });
});

describe('passwordsMatch', () => {
  it('requires non-empty identical strings', () => {
    expect(passwordsMatch('', '')).toBe(false);
    expect(passwordsMatch('Goodstuff1', 'Goodstuff2')).toBe(false);
    expect(passwordsMatch('Goodstuff1', 'Goodstuff1')).toBe(true);
  });
});
