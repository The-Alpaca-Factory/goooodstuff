import { describe, expect, it } from 'vitest';
import { resolveInitialContact } from '../../src/utils/bookingContact';

describe('resolveInitialContact', () => {
  it('prefers the database contact', () => {
    expect(resolveInitialContact(' 081-234-5678 ', '@line')).toBe(
      '081-234-5678',
    );
  });

  it('uses the profile contact unless it contains an @ sign', () => {
    expect(resolveInitialContact(null, 'mylineid')).toBe('mylineid');
    expect(resolveInitialContact(null, 'a@b.co')).toBe('');
  });
});
