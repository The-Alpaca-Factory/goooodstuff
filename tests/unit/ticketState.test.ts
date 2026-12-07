import { describe, expect, it } from 'vitest';
import { getTicketState } from '../../src/utils/ticketState';

const booking = { date: '2026-08-20', time: '14:00' };
const start = Date.parse('2026-08-20T14:00:00+07:00');
const HOUR = 60 * 60 * 1000;

describe('getTicketState', () => {
  it('is valid for a future session', () => {
    expect(getTicketState(booking, start - 5 * 24 * HOUR)).toBe('valid');
  });

  it('is valid just before 24 h after the session start', () => {
    expect(getTicketState(booking, start + 24 * HOUR - 1)).toBe('valid');
  });

  it('is expired from 24 h after the session start', () => {
    expect(getTicketState(booking, start + 24 * HOUR)).toBe('expired');
    expect(getTicketState(booking, start + 25 * HOUR)).toBe('expired');
  });

  it('reads the session time as Bangkok time', () => {
    const utcStart = Date.parse('2026-08-20T07:00:00Z');
    expect(getTicketState(booking, utcStart + 24 * HOUR - 1)).toBe('valid');
    expect(getTicketState(booking, utcStart + 24 * HOUR)).toBe('expired');
  });

  it('is checked-in when checkedIn is set, even after expiry', () => {
    const late = start + 48 * HOUR;
    expect(getTicketState({ ...booking, checkedIn: true }, late)).toBe(
      'checked-in'
    );
  });

  it('is checked-in when checkedInAt is set', () => {
    expect(
      getTicketState({ ...booking, checkedInAt: '2026-08-20T15:00:00Z' }, start)
    ).toBe('checked-in');
  });
});
