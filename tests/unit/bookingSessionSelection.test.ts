import { describe, expect, it } from 'vitest';
import type { Session } from '../../shared/types';
import {
  isSessionOpen,
  pickCheckoutDate,
  pickCheckoutSession,
  pickCheckoutTime,
  pickInitialSession,
} from '../../src/utils/bookingSessionSelection';
import { makeWorkshop } from './fixtures';

function makeSession(overrides: Partial<Session> = {}): Session {
  return {
    id: 's1',
    listingId: 'l1',
    startsAt: '2026-08-20T11:00:00.000Z',
    endsAt: '2026-08-20T13:00:00.000Z',
    dateIso: '2026-08-20',
    startTime: '18:00',
    endTime: '20:00',
    capacity: 8,
    bookedSeats: 0,
    remainingSeats: 8,
    status: 'open',
    ...overrides,
  };
}

const params = (q: string) => new URLSearchParams(q);

describe('isSessionOpen', () => {
  it('needs open status and a free seat', () => {
    expect(isSessionOpen(makeSession())).toBe(true);
    expect(isSessionOpen(makeSession({ remainingSeats: 0 }))).toBe(false);
    expect(isSessionOpen(makeSession({ status: 'full' }))).toBe(false);
  });
});

describe('pickCheckoutSession', () => {
  const full = makeSession({ id: 'full', status: 'full', remainingSeats: 0 });
  const open = makeSession({
    id: 'open',
    dateIso: '2026-08-21',
    startTime: '10:00',
  });

  it('returns null without sessions', () => {
    expect(pickCheckoutSession([], params('sessionId=x'))).toBeNull();
  });

  it('prefers the session id, then date and time', () => {
    expect(pickCheckoutSession([full, open], params('sessionId=full'))).toBe(
      full,
    );
    expect(
      pickCheckoutSession([full, open], params('date=2026-08-21&time=10:00')),
    ).toBe(open);
  });

  it('falls back to the first open session, then the first session', () => {
    expect(pickCheckoutSession([full, open], params(''))).toBe(open);
    expect(pickCheckoutSession([full], params('sessionId=none'))).toBe(full);
  });
});

describe('pickInitialSession', () => {
  const sold = makeSession({
    id: 'sold',
    status: 'full',
    remainingSeats: 0,
    dateIso: '2026-08-22',
  });
  const open22 = makeSession({
    id: 'open22',
    dateIso: '2026-08-22',
    startTime: '09:00',
  });
  const open20 = makeSession({ id: 'open20' });

  it('returns null without sessions', () => {
    expect(pickInitialSession([], params('')).session).toBeNull();
  });

  it('prefers an open session on the requested date', () => {
    expect(
      pickInitialSession([sold, open22, open20], params('date=2026-08-22'))
        .session,
    ).toBe(open22);
  });

  it('falls back to any session on the date, then the first open session', () => {
    expect(
      pickInitialSession([sold, open20], params('date=2026-08-22')).session,
    ).toBe(sold);
    expect(
      pickInitialSession([sold, open20], params('date=2030-01-01')).session,
    ).toBe(open20);
  });

  it('takes the requested Session, also when it is Full', () => {
    expect(
      pickInitialSession([open20, sold], params(`sessionId=${sold.id}`)),
    ).toEqual({ session: sold, requestedGone: false });
  });

  it('chooses nothing when the requested Session is gone', () => {
    const gone = { session: null, requestedGone: true };
    const link = params('sessionId=gone&date=2026-08-22');
    expect(pickInitialSession([sold, open20], link)).toEqual(gone);
    expect(pickInitialSession([], link)).toEqual(gone);
  });
});

describe('pickCheckoutDate and pickCheckoutTime', () => {
  const listing = makeWorkshop({
    slots: { '2026-08-20': ['18:00', '19:30'], '2026-08-21': [] },
    defaultDate: '2026-08-20',
    defaultTime: '18:00',
  });

  it('uses the session when there is one', () => {
    const s = makeSession({ dateIso: '2026-09-01', startTime: '07:00' });
    expect(pickCheckoutDate(listing, s, params(''))).toBe('2026-09-01');
    expect(pickCheckoutTime(listing, s, '2026-09-01', params(''))).toBe(
      '07:00',
    );
  });

  it('accepts a date with slots and ignores one without', () => {
    expect(pickCheckoutDate(listing, null, params('date=2026-08-20'))).toBe(
      '2026-08-20',
    );
    expect(pickCheckoutDate(listing, null, params('date=2026-08-21'))).toBe(
      '2026-08-20',
    );
  });

  it('accepts a listed time and falls back to the first slot or default', () => {
    expect(
      pickCheckoutTime(listing, null, '2026-08-20', params('time=19:30')),
    ).toBe('19:30');
    expect(
      pickCheckoutTime(listing, null, '2026-08-20', params('time=23:00')),
    ).toBe('18:00');
    expect(pickCheckoutTime(listing, null, '2030-01-01', params(''))).toBe(
      '18:00',
    );
  });
});
