import { describe, expect, it } from 'vitest';
import { formatHostListingError } from '../../src/services/hostListingsService';
import { DEFAULT_STATE } from '../../src/store/persistedState';
import type { StoreState } from '../../src/store/storeActionDeps';
import {
  PAID_DRAFT_TOAST,
  PAID_TOGGLE_BLOCKED_TOAST,
  applyCreateHostListing,
  applyToggleHostListingStatus,
  applyUpdateHostListing,
  resolveLocalListingPublishStatus,
} from '../../src/store/useHostListingActions';
import type {
  CreateHostListingInput,
  StudioVerificationStatus,
} from '../../src/types';
import {
  canPublishListing,
  isPaidPublishBlocked,
} from '../../src/utils/listingForm';
import { makeWorkshop } from './fixtures';

function makeInput(
  overrides: Partial<CreateHostListingInput> = {},
): CreateHostListingInput {
  return {
    title: 'Matcha Whisking',
    category: 'Craft',
    hostName: 'Ari Studio',
    neighborhood: 'Ari',
    meetingPoint: 'Ari Soi 4',
    tagline: 'Hands-on matcha session',
    price: 850,
    youthAllowed: true,
    durationHours: 2,
    maxGroupSize: 8,
    mapPos: { x: 50, y: 50 },
    images: [{ url: 'cover.jpg', alt: 'Cover' }],
    slots: { '2026-12-12': ['14:00'] },
    about: { intro: 'Intro', steps: [], included: ['Tea'], goodToKnow: [] },
    status: 'published',
    promptPayQr: { qrImageUrl: 'qr.png' },
    ...overrides,
  };
}

function makeState(
  status?: StudioVerificationStatus,
  overrides: Partial<StoreState> = {},
): StoreState {
  return {
    ...DEFAULT_STATE,
    bookings: [],
    hostWorkshops: [],
    hostPromptPayQr: null,
    profile: {
      ...DEFAULT_STATE.profile,
      role: 'host',
      studioName: 'Ari Studio',
      studioVerificationStatus: status,
    },
    ...overrides,
  };
}

describe('free vs paid publish gating', () => {
  const nonApprovedStatuses: Array<StudioVerificationStatus | undefined> = [
    undefined,
    'unverified',
    'pending',
    'rejected',
  ];

  it('allows free (฿0) workshops to publish regardless of verification status', () => {
    for (const status of [...nonApprovedStatuses, 'approved' as const]) {
      expect(canPublishListing(0, status)).toBe(true);
      expect(isPaidPublishBlocked(0, status)).toBe(false);
      expect(resolveLocalListingPublishStatus('published', 0, status)).toEqual({
        status: 'published',
        blockedPaidPublish: false,
      });
    }
  });

  it('blocks paid (> ฿0) publishing when Studio is not approved', () => {
    for (const status of nonApprovedStatuses) {
      expect(canPublishListing(500, status)).toBe(false);
      expect(isPaidPublishBlocked(500, status)).toBe(true);
      expect(
        resolveLocalListingPublishStatus('published', 500, status),
      ).toEqual({
        status: 'paused',
        blockedPaidPublish: true,
      });
      expect(resolveLocalListingPublishStatus('paused', 500, status)).toEqual({
        status: 'paused',
        blockedPaidPublish: false,
      });
    }

    expect(canPublishListing(500, 'approved')).toBe(true);
    expect(isPaidPublishBlocked(500, 'approved')).toBe(false);
    expect(
      resolveLocalListingPublishStatus('published', 500, 'approved'),
    ).toEqual({
      status: 'published',
      blockedPaidPublish: false,
    });
  });
});

describe('localStorage fallback host listing actions', () => {
  const nonApprovedStatuses: Array<StudioVerificationStatus | undefined> = [
    undefined,
    'unverified',
    'pending',
    'rejected',
  ];

  it('publishes free listings immediately for unverified, pending, and rejected Studios', () => {
    for (const status of nonApprovedStatuses) {
      const outcome = applyCreateHostListing(
        makeState(status),
        makeInput({ price: 0, status: 'published', promptPayQr: undefined }),
        [],
      );
      expect(outcome.created.status).toBe('published');
      expect(outcome.created.price).toBe(0);
      expect(outcome.toastMessage).toBe('Workshop published to Discover');
    }
  });

  it('coerces paid publish attempts to paused draft when Studio is not approved', () => {
    for (const status of nonApprovedStatuses) {
      const outcome = applyCreateHostListing(
        makeState(status),
        makeInput({ price: 950, status: 'published' }),
        [],
      );
      expect(outcome.created.status).toBe('paused');
      expect(outcome.nextState.hostWorkshops[0].status).toBe('paused');
      expect(outcome.toastMessage).toBe(PAID_DRAFT_TOAST);
    }
  });

  it('keeps explicit paused drafts as paused without blocking toast', () => {
    const outcome = applyCreateHostListing(
      makeState('unverified'),
      makeInput({ price: 950, status: 'paused' }),
      [],
    );
    expect(outcome.created.status).toBe('paused');
    expect(outcome.toastMessage).toBe('Workshop saved as paused');
  });

  it('allows approved Studios to create and publish paid listings', () => {
    const outcome = applyCreateHostListing(
      makeState('approved'),
      makeInput({ price: 950, status: 'published' }),
      [],
    );
    expect(outcome.created.status).toBe('published');
    expect(outcome.toastMessage).toBe('Workshop published to Discover');
  });

  it('coerces an existing published free listing to paused if an unapproved Host raises price > 0', () => {
    const existing = makeWorkshop({
      slug: 'free-walk',
      price: 0,
      status: 'published',
    });
    const state = makeState('unverified', { hostWorkshops: [existing] });

    const outcome = applyUpdateHostListing(
      state,
      'free-walk',
      makeInput({ title: 'Paid Walk', price: 350, status: 'published' }),
    );
    expect(outcome.updated?.status).toBe('paused');
    expect(outcome.updated?.price).toBe(350);
    expect(outcome.toastMessage).toBe(PAID_DRAFT_TOAST);
  });

  it('allows updating a published free listing without verification', () => {
    const existing = makeWorkshop({
      slug: 'free-walk',
      price: 0,
      status: 'published',
    });
    const state = makeState('pending', { hostWorkshops: [existing] });

    const outcome = applyUpdateHostListing(
      state,
      'free-walk',
      makeInput({ title: 'Updated Free Walk', price: 0, status: 'published' }),
    );
    expect(outcome.updated?.status).toBe('published');
    expect(outcome.toastMessage).toBe('Workshop updated');
  });

  it('blocks toggling a paused paid listing to published when not approved, while allowing free listings', () => {
    const pausedPaid = makeWorkshop({
      slug: 'paid-clay',
      price: 750,
      status: 'paused',
    });
    const pausedFree = makeWorkshop({
      slug: 'free-sketch',
      price: 0,
      status: 'paused',
    });

    for (const status of nonApprovedStatuses) {
      const state = makeState(status, {
        hostWorkshops: [pausedPaid, pausedFree],
      });

      const paidToggle = applyToggleHostListingStatus(state, 'paid-clay');
      expect(paidToggle.nextState).toBe(state);
      expect(paidToggle.toastMessage).toBe(PAID_TOGGLE_BLOCKED_TOAST);

      const freeToggle = applyToggleHostListingStatus(state, 'free-sketch');
      expect(
        freeToggle.nextState.hostWorkshops.find((w) => w.slug === 'free-sketch')
          ?.status,
      ).toBe('published');
      expect(freeToggle.toastMessage).toBe('Workshop published to Discover');
    }

    const approvedState = makeState('approved', {
      hostWorkshops: [pausedPaid],
    });
    const approvedToggle = applyToggleHostListingStatus(
      approvedState,
      'paid-clay',
    );
    expect(approvedToggle.nextState.hostWorkshops[0].status).toBe('published');
    expect(approvedToggle.toastMessage).toBe('Workshop published to Discover');
  });
});

describe('formatHostListingError', () => {
  it('clarifies that Host Verification gates paid workshops while free ฿0 workshops can publish immediately', () => {
    const msg = formatHostListingError(
      'Forbidden: studio must have approved Host Verification before publishing a paid listing (current status: unverified)',
    );
    expect(msg).toMatch(/Host Verification/i);
    expect(msg).toMatch(/paid/i);
    expect(msg).toMatch(/Free \(฿0\)/i);
    expect(msg).toMatch(/draft/i);
  });

  it('formats Static PromptPay QR errors', () => {
    expect(
      formatHostListingError('Paid listings require a Static PromptPay QR'),
    ).toMatch(/Static PromptPay QR/i);
  });
});
