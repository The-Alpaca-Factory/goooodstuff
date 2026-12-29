// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';

vi.mock('../../src/services/analytics', async (orig) => ({
  ...(await orig<typeof import('../../src/services/analytics')>()),
  ...(await import('./helpers/listingRefreshBackend')).fakeAnalytics,
}));
vi.mock(
  '../../src/components/NavDrawer',
  async () => (await import('./helpers/listingRefreshBackend')).fakeNavDrawer,
);
vi.mock(
  '../../src/services/prefetchedListings',
  async () =>
    (await import('./helpers/listingRefreshBackend')).fakePrefetchedListings,
);
vi.mock('../../src/services/listingsService', async (orig) => ({
  ...(await orig<typeof import('../../src/services/listingsService')>()),
  ...(await import('./helpers/listingRefreshBackend')).fakeListingsService,
}));
vi.mock('../../src/services/reviewsService', async (orig) => ({
  ...(await orig<typeof import('../../src/services/reviewsService')>()),
  ...(await import('./helpers/listingRefreshBackend')).fakeReviewsService,
}));
vi.mock('../../src/services/bookingsService', async (orig) => ({
  ...(await orig<typeof import('../../src/services/bookingsService')>()),
  ...(await import('./helpers/listingRefreshBackend')).fakeBookingsService,
}));
vi.mock('../../src/services/cancellationService', async (orig) => ({
  ...(await orig<typeof import('../../src/services/cancellationService')>()),
  ...(await import('./helpers/listingRefreshBackend')).fakeCancellationService,
}));
vi.mock('../../src/services/hostListingsService', async (orig) => ({
  ...(await orig<typeof import('../../src/services/hostListingsService')>()),
  ...(await import('./helpers/listingRefreshBackend')).fakeHostListingsService,
}));
vi.mock('../../src/services/hostGuestsService', async (orig) => ({
  ...(await orig<typeof import('../../src/services/hostGuestsService')>()),
  ...(await import('./helpers/listingRefreshBackend')).fakeHostGuestsService,
}));

import { backend, listingReads, SLUG } from './helpers/listingRefreshBackend';
import {
  openListing,
  startApp,
  stopApp,
  type App,
} from './helpers/listingRefreshHarness';

afterEach(stopApp);

// Discover loaded, then the Listing opened once so its page data is cached
async function discoverWithPrimedListing(): Promise<App> {
  const app = await startApp('/discover');
  expect(app.text()).toContain('3 seats left');
  await openListing(app, SLUG);
  expect(listingReads()).toBe(1);
  return app;
}

async function expectFreshAfter(app: App, seatsText: string, reads: number) {
  await app.go('/discover');
  expect(app.text()).toContain(seatsText);
  await openListing(app, SLUG);
  expect(listingReads()).toBe(reads);
}

async function expectUntouchedAfter(app: App) {
  await app.go('/discover');
  expect(app.text()).toContain('3 seats left');
  await openListing(app, SLUG);
  expect(listingReads()).toBe(1);
}

describe.each([
  ['My Bookings', '/bookings', 'Cancel Pottery Night'],
  ['the Ticket', '/booking/b1/ticket', 'Cancel Booking'],
])('Guest cancel on %s', (_name, path, openLabel) => {
  it('shows the new Seat count on Discover and reads the Listing again', async () => {
    const app = await discoverWithPrimedListing();
    await app.go(path);
    await app.click(openLabel);
    await app.click('YES, CANCEL');
    expect(backend.bookingCancelled).toBe(true);
    await expectFreshAfter(app, '4 seats left', 2);
  });

  it('refreshes nothing when the cancel fails', async () => {
    const app = await discoverWithPrimedListing();
    await app.go(path);
    backend.failNext =
      'This booking is non-refundable under its cancellation policy';
    await app.click(openLabel);
    await app.click('YES, CANCEL');
    expect(app.text()).toContain(
      'This booking is non-refundable under its cancellation policy',
    );
    await expectUntouchedAfter(app);
  });
});

describe('Mark as Full on the Guest List', () => {
  async function markFull(app: App) {
    await app.go(`/host/${SLUG}/guests`);
    const dates = Array.from(
      app.container.querySelectorAll<HTMLButtonElement>(
        '[aria-label="Filter by session date"] button',
      ),
    );
    await app.clickElement(dates.find((b) => b.textContent?.includes('2099'))!);
    await app.click('Mark as Full');
  }

  it('shows Sold out on Discover and reads the Listing again, both ways', async () => {
    const app = await discoverWithPrimedListing();
    await markFull(app);
    expect(backend.markedFull).toBe(true);
    expect(app.text()).toContain('Full · marked by you');
    expect(app.text()).not.toContain('Cancel Session');
    await expectFreshAfter(app, 'Sold out', 2);

    await app.go(`/host/${SLUG}/guests`);
    const dates = Array.from(
      app.container.querySelectorAll<HTMLButtonElement>(
        '[aria-label="Filter by session date"] button',
      ),
    );
    await app.clickElement(dates.find((b) => b.textContent?.includes('2099'))!);
    await app.click('Reopen');
    expect(backend.markedFull).toBe(false);
    await expectFreshAfter(app, '3 seats left', 3);
  });

  it('refreshes nothing when the change fails', async () => {
    const app = await discoverWithPrimedListing();
    backend.failNext = 'Session not found';
    await markFull(app);
    expect(app.text()).not.toContain('Full · marked by you');
    await expectUntouchedAfter(app);
  });
});

describe('Host actions drop the cached Listing page copy', () => {
  async function primedListing(): Promise<App> {
    const app = await startApp('/discover');
    await openListing(app, SLUG);
    expect(listingReads()).toBe(1);
    return app;
  }

  const actions: Array<[string, string, (app: App) => Promise<void>]> = [
    [
      'publishing a draft',
      '/host',
      async (app) => {
        backend.status = 'paused';
        await app.go('/discover');
        await app.go('/host');
        await app.click('Publish Pottery Night');
      },
    ],
    [
      'deleting',
      '/host',
      async (app) => {
        backend.status = 'paused';
        await app.go('/discover');
        await app.go('/host');
        await app.click('More options');
        await app.click('Delete Pottery Night');
        await app.click('DELETE WORKSHOP');
      },
    ],
    [
      'editing',
      `/host/${SLUG}/edit?step=preview`,
      async (app) => app.click('Save changes'),
    ],
  ];

  it.each(actions)('after %s a Listing', async (_name, page, act) => {
    const app = await primedListing();
    await app.go(page);
    await act(app);
    await openListing(app, SLUG);
    expect(listingReads()).toBe(2);
  });

  it.each(actions)(
    'a failed %s keeps the cached copy',
    async (_name, page, act) => {
      const app = await primedListing();
      await app.go(page);
      backend.failNext = 'Server said no';
      await act(app);
      await openListing(app, SLUG);
      expect(listingReads()).toBe(1);
    },
  );
});
