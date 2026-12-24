import { describe, expect, it } from 'vitest';
import {
  cutGuestName,
  validateGuestDetails,
} from '../../src/utils/guestDetails';
import { checkInOpensAt } from '../../src/utils/checkInWindow';

const ok = { name: 'Nok', contact: '081-234-5678', note: '' };

describe('Guest detail limits', () => {
  it('accepts values at the limits and Thai letters and digits', () => {
    expect(
      validateGuestDetails({
        name: 'ก'.repeat(100),
        contact: 'ก'.repeat(100),
        note: 'ก'.repeat(280),
      }),
    ).toEqual({});
    expect(validateGuestDetails({ ...ok, contact: '๐๘๑' })).toEqual({});
  });

  it('refuses each value over its limit', () => {
    expect(
      validateGuestDetails({
        name: 'a'.repeat(101),
        contact: '1'.repeat(101),
        note: 'a'.repeat(281),
      }),
    ).toEqual({
      name: 'Guest name must be 100 characters or fewer',
      contact: 'Guest contact must be 100 characters or fewer',
      note: 'Guest note must be 280 characters or fewer',
    });
  });

  it('refuses a contact with no letter or digit', () => {
    expect(validateGuestDetails({ ...ok, contact: ' @-🙂 ' })).toEqual({
      contact: 'Guest contact must include a letter or a number',
    });
  });

  it('cuts a profile name to 100 characters without splitting one', () => {
    expect(cutGuestName('🙂'.repeat(120))).toBe('🙂'.repeat(100));
  });
});

describe('Check-in window', () => {
  const now = Date.parse('2026-08-20T00:00:00Z');

  it('gives the opening time only while Check-in is closed', () => {
    expect(checkInOpensAt('2026-08-20T12:00:01Z', now)).toBe(
      '2026-08-20T00:00:01.000Z',
    );
    expect(checkInOpensAt('2026-08-20T12:00:00Z', now)).toBeNull();
  });
});
