import { describe, expect, it } from 'vitest';
import {
  derivePrimaryAreaFromAddress,
  formatStudioAddress,
} from '../../src/utils/studioAddress';

describe('derivePrimaryAreaFromAddress', () => {
  it('matches known Bangkok neighborhoods mentioned in the address', () => {
    expect(
      derivePrimaryAreaFromAddress({
        line1: '12 Ari Soi 4',
        city: 'Bangkok',
        postalCode: '10400',
      }),
    ).toBe('Ari');
    expect(
      derivePrimaryAreaFromAddress({
        line1: '99 Sukhumvit 55',
        line2: 'Thonglor',
        city: 'Bangkok',
        postalCode: '10110',
      }),
    ).toBe('Thonglor');
  });

  it('falls back to city when no preset neighborhood is mentioned', () => {
    expect(
      derivePrimaryAreaFromAddress({
        line1: '123 Street',
        city: 'Bangkok',
        postalCode: '12345',
      }),
    ).toBe('Bangkok');
  });
});

describe('formatStudioAddress', () => {
  it('joins non-empty address parts with commas', () => {
    expect(
      formatStudioAddress({
        line1: '123 Street',
        line2: '   ',
        city: 'Bangkok',
        postalCode: '12345',
      }),
    ).toBe('123 Street, Bangkok, 12345');
  });
});
