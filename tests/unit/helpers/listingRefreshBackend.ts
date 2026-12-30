// Fake service layer for the joined tests: only service functions are faked.
// It imports no app UI, so a test file's vi.mock factories can load it without a cycle.
import type { Listing } from '../../../shared/types';
import type { LiveBooking } from '../../../src/services/bookingsService';
import { makeBooking, makeWorkshop } from '../fixtures';

export const SLUG = 'pottery';
export const CAPACITY = 4;

interface BackendState {
  seats: number;
  status: 'published' | 'paused';
  deleted: boolean;
  bookingCancelled: boolean;
  markedFull: boolean;
  failNext: string | null;
  listingReads: number;
}

const initial = (): BackendState => ({
  seats: 3,
  status: 'published',
  deleted: false,
  bookingCancelled: false,
  markedFull: false,
  failNext: null,
  listingReads: 0,
});

// The fake database. Tests read it to assert on service calls and change it to model other Users
export const backend = initial();

export function resetBackend() {
  Object.assign(backend, initial());
}

function takeFailure(): string | null {
  const message = backend.failNext;
  backend.failNext = null;
  return message;
}

function listing(overrides: Partial<Listing> = {}): Listing {
  return makeWorkshop({
    id: 'l1',
    slug: SLUG,
    title: 'Pottery Night',
    categories: ['Craft'],
    googleMapsUrl: 'https://maps.app.goo.gl/pottery',
    price: 0,
    youthAllowed: false,
    youthPrice: 0,
    slots: { '2099-01-01': ['10:00'] },
    images: [
      { url: 'https://img.test/p1.jpg', alt: 'Pottery 1' },
      { url: 'https://img.test/p2.jpg', alt: 'Pottery 2' },
      { url: 'https://img.test/p3.jpg', alt: 'Pottery 3' },
    ],
    remainingSeats: backend.markedFull ? 0 : backend.seats,
    status: backend.status,
    ...overrides,
  });
}

const hostSession = () => ({
  id: 's1',
  listingId: 'l1',
  startsAt: '2099-01-01T03:00:00.000Z',
  endsAt: '2099-01-01T05:00:00.000Z',
  dateIso: '2099-01-01',
  startTime: '10:00',
  endTime: '12:00',
  capacity: CAPACITY,
  bookedSeats: CAPACITY - backend.seats,
  remainingSeats: backend.seats,
  status: backend.markedFull ? ('full' as const) : ('open' as const),
  hostMarkedFull: backend.markedFull,
});

export const studio = {
  id: 'st1',
  owner_id: 'u1',
  name: 'Clay Studio',
  bio: null,
  verification_status: 'verified',
  teaching_categories: [],
};

function liveBooking(): LiveBooking {
  return {
    ...makeBooking({
      id: 'b1',
      activitySlug: SLUG,
      activityTitle: 'Pottery Night',
      totalPrice: 0,
      status: backend.bookingCancelled ? 'cancelled' : 'upcoming',
    }),
    source: 'supabase',
    sessionId: 's1',
    listingId: 'l1',
    studioId: 'st1',
    startsAt: '2099-01-01T03:00:00.000Z',
    endsAt: '2099-01-01T05:00:00.000Z',
    dbStatus: backend.bookingCancelled ? 'cancelled' : 'confirmed',
    dbPaymentMethod: 'promptpay',
    cancellationPolicySnapshot: 'free_24h',
  };
}

// Service fakes, spread over the real modules by the test file's vi.mock factories
export const fakeListingsService = {
  fetchPublishedListings: async () => ({
    listings: [listing({ cardOnly: true })],
    error: null,
  }),
  fetchPublishedListingBySlug: async () => {
    backend.listingReads += 1;
    return { listing: listing(), error: null };
  },
  fetchListingsBySlugs: async () => ({ listings: [], error: null }),
};

export const fakeReviewsService = {
  fetchListingReviewsBySlug: async () => ({ reviews: [], error: null }),
  fetchListingReviews: async () => ({ reviews: [], error: null }),
  getReviewEligibility: async () => ({
    eligibility: {
      canSubmit: false,
      hasReviewed: false,
      existingReviewId: null,
      eligibleBookingId: null,
      reason: 'unconfigured',
    },
    error: null,
  }),
};

export const fakePrefetchedListings = {
  readInjectedListings: () => null,
  takeEarlyListings: async () => null,
};

export const fakeBookingsService = {
  fetchMyBookings: async () => ({ bookings: [liveBooking()], error: null }),
  fetchBookingById: async () => ({ booking: liveBooking(), error: null }),
};

export const fakeCancellationService = {
  guestCancelBooking: async () => {
    const error = takeFailure();
    if (error) return { booking: null, error };
    backend.bookingCancelled = true;
    backend.seats += 1;
    return { booking: { status: 'cancelled' }, error: null };
  },
};

export const fakeHostListingsService = {
  setSessionMarkedFull: async (_id: string, markedFull: boolean) => {
    const error = takeFailure();
    if (error) return { session: null, error };
    backend.markedFull = markedFull;
    return { session: hostSession(), error: null };
  },
  fetchMyStudioListings: async () => ({
    studio,
    listings: backend.deleted ? [] : [listing()],
    error: null,
  }),
  fetchMyListingBySlug: async () => ({
    studio,
    listing: listing({ sessions: [hostSession()] }),
    error: null,
  }),
  toggleListingStatus: async (_id: string, next: 'published' | 'paused') => {
    const error = takeFailure();
    if (error) return { listing: null, error };
    backend.status = next;
    return { listing: listing(), error: null };
  },
  duplicateListing: async () => {
    const error = takeFailure();
    if (error) return { listing: null, error };
    return {
      listing: listing({
        id: 'l2',
        slug: `${SLUG}-copy`,
        title: 'Pottery Night (Copy)',
        status: 'paused',
        slots: {},
        sessions: [],
      }),
      error: null,
    };
  },
  deleteListing: async () => {
    const error = takeFailure();
    if (error) return { error };
    backend.deleted = true;
    return { error: null };
  },
  updateListingWithSessions: async () => {
    const error = takeFailure();
    if (error) return { listing: null, error };
    return { listing: listing(), error: null };
  },
};

export const fakeHostGuestsService = {
  fetchListingBookingsForHost: async () => ({ bookings: [], error: null }),
  fetchHostStudioBookingSummaries: async () => ({
    summariesByListingId: {},
    error: null,
  }),
};

export const fakeAnalytics = {
  track: () => undefined,
};

export const fakeNavDrawer = { NavDrawer: () => null };

export const listingReads = () => backend.listingReads;
