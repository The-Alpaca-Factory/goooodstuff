import { describe, expect, it } from 'vitest';
import { resolveInitialContact } from '../../src/utils/bookingContact';

describe('resolveInitialContact', () => {
  it('prefers the database contact', () => {
    expect(resolveInitialContact(' 081-234-5678 ', '@line', '090', true)).toBe(
      '081-234-5678',
    );
  });

  it('uses the profile contact unless it contains an @ sign', () => {
    expect(resolveInitialContact(null, 'mylineid', undefined, true)).toBe(
      'mylineid',
    );
    expect(resolveInitialContact(null, 'a@b.co', undefined, true)).toBe('');
  });

  it('uses the profile phone only without Supabase', () => {
    expect(
      resolveInitialContact(undefined, undefined, ' 090-000-0000 ', false),
    ).toBe('090-000-0000');
    expect(
      resolveInitialContact(undefined, undefined, '090-000-0000', true),
    ).toBe('');
  });
});
