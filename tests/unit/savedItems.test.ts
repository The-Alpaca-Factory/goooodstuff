import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { loadInitialState } from '../../src/store/persistedState';
import {
  sanitizeBooking,
  sanitizeHostWorkshop,
} from '../../src/store/savedItems';
import { makeBooking, makeWorkshop } from './fixtures';

const roundTrip = <T>(value: T): T => JSON.parse(JSON.stringify(value));

describe('sanitizeBooking', () => {
  it('keeps a valid booking with no change', () => {
    const booking = makeBooking({ notes: 'Window seat', checkedIn: true });
    expect(roundTrip(sanitizeBooking(booking))).toEqual(booking);
  });

  it('drops a booking without a required field', () => {
    expect(sanitizeBooking(null)).toBeUndefined();
    expect(sanitizeBooking('b1')).toBeUndefined();
    expect(
      sanitizeBooking({ ...makeBooking(), id: undefined }),
    ).toBeUndefined();
    expect(sanitizeBooking(makeBooking({ activitySlug: '' }))).toBeUndefined();
    expect(
      sanitizeBooking({ ...makeBooking(), date: 20260820 }),
    ).toBeUndefined();
    expect(sanitizeBooking(makeBooking({ date: 'tomorrow' }))).toBeUndefined();
    expect(sanitizeBooking({ ...makeBooking(), time: null })).toBeUndefined();
  });

  it('fills invalid optional fields with safe defaults', () => {
    const booking = sanitizeBooking({
      ...makeBooking(),
      status: 'lost',
      category: 'Space',
      adults: '2',
      createdAt: 5,
      notes: { text: 'x' },
      paymentMethod: 'bitcoin',
    });
    expect(booking).toMatchObject({
      status: 'upcoming',
      category: 'Other',
      adults: 0,
      createdAt: '',
      paymentMethod: 'promptpay',
    });
    expect(booking?.notes).toBeUndefined();
  });

  it('rewrites a saved PNG activity photo to WebP', () => {
    const booking = sanitizeBooking(
      makeBooking({
        activityImage: '/goooodstuff/images/activities/yoga-1.png',
      }),
    );
    expect(booking?.activityImage).toBe(
      '/goooodstuff/images/activities/yoga-1.webp',
    );
  });

  it('keeps legacy payment methods for their labels', () => {
    for (const method of ['card', 'apple-pay', 'paypal'] as const) {
      expect(
        sanitizeBooking(makeBooking({ paymentMethod: method }))?.paymentMethod,
      ).toBe(method);
    }
  });
});

describe('sanitizeHostWorkshop', () => {
  it('keeps a valid workshop with no change', () => {
    const workshop = makeWorkshop();
    expect(roundTrip(sanitizeHostWorkshop(workshop))).toEqual(workshop);
  });

  it('rewrites saved PNG activity photos to WebP', () => {
    const workshop = sanitizeHostWorkshop(
      makeWorkshop({
        images: [{ url: '/images/activities/wine-2.png', alt: 'Wine' }],
      }),
    );
    expect(workshop?.images[0].url).toBe('/images/activities/wine-2.webp');
  });

  it('drops a workshop without a slug, title or image', () => {
    expect(sanitizeHostWorkshop(undefined)).toBeUndefined();
    expect(sanitizeHostWorkshop(makeWorkshop({ slug: '' }))).toBeUndefined();
    expect(
      sanitizeHostWorkshop({ ...makeWorkshop(), title: 7 }),
    ).toBeUndefined();
    expect(sanitizeHostWorkshop(makeWorkshop({ images: [] }))).toBeUndefined();
    expect(
      sanitizeHostWorkshop({ ...makeWorkshop(), images: [{ alt: 'no url' }] }),
    ).toBeUndefined();
  });

  it('repairs broken nested fields', () => {
    const workshop = sanitizeHostWorkshop({
      ...makeWorkshop(),
      slots: { '2026-08-20': ['18:00', 3], bad: ['10:00'] },
      about: 'oops',
      reviews: 'none',
      mapPos: null,
      sessions: 'x',
      price: 'free',
    });
    expect(workshop).toMatchObject({
      slots: { '2026-08-20': ['18:00'] },
      about: { intro: '', steps: [], included: [], goodToKnow: [] },
      reviews: [],
      mapPos: { x: 50, y: 50 },
      price: 0,
    });
    expect(workshop?.sessions).toBeUndefined();
  });
});

describe('loadInitialState with invalid saved items', () => {
  let store: Map<string, string>;

  beforeEach(() => {
    store = new Map();
    vi.stubGlobal('window', {
      localStorage: {
        getItem: (key: string) => store.get(key) ?? null,
        setItem: (key: string, value: string) => store.set(key, value),
      },
    });
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('drops only the invalid booking and workshop', () => {
    const goodBooking = makeBooking();
    const goodWorkshop = makeWorkshop();
    store.set(
      'goooodstuff_poc_v1',
      JSON.stringify({
        bookings: [goodBooking, { id: 'b2' }, 'junk'],
        hostWorkshops: [goodWorkshop, { slug: 'broken' }, null],
      }),
    );
    const state = loadInitialState();
    expect(roundTrip(state.bookings)).toEqual([goodBooking]);
    expect(roundTrip(state.hostWorkshops)).toEqual([goodWorkshop]);
  });
});
