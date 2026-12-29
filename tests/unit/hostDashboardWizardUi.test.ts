// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, createElement } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { QueryClientProvider, type QueryClient } from '@tanstack/react-query';
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom';
import { createQueryClient } from '../../src/lib/queryClient';
import { queryKeys } from '../../src/lib/queryKeys';
import type { StudioRow } from '../../src/lib/supabase';
import type { Listing } from '../../shared/types';
import { track } from '../../src/services/analytics';
import { AuthFake, type AuthFakeValue } from './fakes/authFake';
import { makeWorkshop } from './fixtures';

(
  globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }
).IS_REACT_ACT_ENVIRONMENT = true;

const mocks = vi.hoisted(() => ({
  fetchMyStudio: vi.fn(),
  fetchMyStudioListings: vi.fn(),
  fetchSummaries: vi.fn(),
  toggle: vi.fn(),
  duplicate: vi.fn(),
  remove: vi.fn(),
  invalidateListingCache: vi.fn(),
  showToast: vi.fn(),
}));

vi.mock('../../src/services/analytics', () => ({ track: vi.fn() }));
vi.mock('../../src/services/studioService', () => ({
  fetchMyStudio: mocks.fetchMyStudio,
}));
vi.mock('../../src/services/hostListingsService', () => ({
  fetchMyStudioListings: mocks.fetchMyStudioListings,
  toggleListingStatus: mocks.toggle,
  duplicateListing: mocks.duplicate,
  deleteListing: mocks.remove,
}));
vi.mock('../../src/services/hostGuestsService', () => ({
  fetchHostStudioBookingSummaries: mocks.fetchSummaries,
}));
vi.mock('../../src/services/listingPrefetch', () => ({
  invalidateListingCache: mocks.invalidateListingCache,
}));
vi.mock('../../src/store/appStore', () => ({
  useAppStore: () => ({
    profile: { name: 'Host', teachingCategories: [] },
    showToast: mocks.showToast,
  }),
}));
vi.mock('../../src/components/NavDrawer', () => ({ NavDrawer: () => null }));

import HostDashboardPage from '../../src/pages/host/HostDashboardPage';
import HostStudioProfilePage from '../../src/pages/host/HostStudioProfilePage';

const approvedStudio = {
  id: 's1',
  owner_id: 'u1',
  name: 'Ari Clay Studio',
  slug: 'ari-clay-studio',
  bio: 'Clay studio',
  primary_neighborhood: 'Ari',
  verification_status: 'approved',
  default_google_maps_url: 'https://maps.app.goo.gl/studio-ari',
  default_meeting_point: 'Soi Ari 4',
  teaching_categories: ['Craft'],
} as unknown as StudioRow;

const unverifiedStudio = {
  ...approvedStudio,
  verification_status: 'unverified',
} as unknown as StudioRow;

const publishedWorkshop: Listing = makeWorkshop({
  id: 'l-pub',
  slug: 'wheel-throwing',
  title: 'Wheel Throwing',
  status: 'published',
  categories: ['Craft'],
  price: 0,
  youthAllowed: false,
  googleMapsUrl: 'https://maps.app.goo.gl/studio-ari',
  slots: { '2099-03-10': ['14:00'] },
});

const readyDraftWorkshop: Listing = makeWorkshop({
  id: 'l-ready',
  slug: 'matcha-bowl-draft',
  title: 'Matcha Bowl Draft',
  status: 'paused',
  categories: ['Craft'],
  about: {
    intro: 'Hand-build your own matcha bowl',
    steps: [],
    included: [],
    goodToKnow: [],
  },
  price: 0,
  youthAllowed: false,
  googleMapsUrl: undefined,
  meetingPoint: 'Soi Ari 4',
  slots: { '2099-03-12': ['10:00'] },
});

const incompleteZeroSessionDraft: Listing = makeWorkshop({
  id: 'l-inc-sessions',
  slug: 'clay-copy',
  title: 'Wheel Throwing (Copy)',
  status: 'paused',
  categories: ['Craft'],
  about: {
    intro: 'Copied workshop ready for dates',
    steps: [],
    included: [],
    goodToKnow: [],
  },
  price: 0,
  youthAllowed: false,
  googleMapsUrl: 'https://maps.app.goo.gl/studio-ari',
  slots: {},
  sessions: [],
});

const incompleteZeroPhotoDraft: Listing = makeWorkshop({
  id: 'l-inc-photos',
  slug: 'blank-draft',
  title: 'Blank Draft',
  status: 'paused',
  images: [],
  categories: [],
  about: { intro: '', steps: [], included: [], goodToKnow: [] },
  price: 0,
  youthAllowed: false,
  googleMapsUrl: '',
  slots: {},
  sessions: [],
});

let container: HTMLDivElement;
let root: Root;
let client: QueryClient;
let currentLocation = '';
let auth: AuthFakeValue;

function LocationProbe() {
  const loc = useLocation();
  currentLocation = `${loc.pathname}${loc.search}`;
  return createElement(
    'div',
    { 'data-testid': 'route-target' },
    currentLocation,
  );
}

async function settle() {
  await act(async () => {
    for (let i = 0; i < 5; i += 1) await new Promise((r) => setTimeout(r, 0));
  });
}

async function mountRoute(initialPath: string) {
  currentLocation = initialPath;
  await act(async () =>
    root.render(
      createElement(
        QueryClientProvider,
        { client },
        createElement(
          AuthFake,
          { value: auth },
          createElement(
            MemoryRouter,
            { initialEntries: [initialPath] },
            createElement(
              Routes,
              null,
              createElement(Route, {
                path: '/host',
                element: createElement(HostDashboardPage),
              }),
              createElement(Route, {
                path: '/host/studio',
                element: createElement(HostStudioProfilePage),
              }),
              createElement(Route, {
                path: '/host/:slug/edit',
                element: createElement(LocationProbe),
              }),
              createElement(Route, {
                path: '*',
                element: createElement(LocationProbe),
              }),
            ),
          ),
        ),
      ),
    ),
  );
  await settle();
}

async function mountDashboard() {
  await mountRoute('/host');
}

async function openCardMenu(title: string) {
  const card = [...container.querySelectorAll('article')].find((el) =>
    el.textContent?.includes(title),
  );
  const trigger = card?.querySelector<HTMLButtonElement>(
    '[aria-label="More options"]',
  );
  if (!trigger) throw new Error(`More options menu not found for: ${title}`);
  await act(async () => trigger.click());
  await settle();
}

function deferred<T>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((r) => {
    resolve = r;
  });
  return { promise, resolve };
}

function findButton(label: string): HTMLButtonElement | undefined {
  // The body, not the container: the share sheet is a portal
  return [...document.body.querySelectorAll('button')].find((b) => {
    const aria = b.getAttribute('aria-label') ?? '';
    const txt = b.textContent ?? '';
    return aria === label || txt.includes(label);
  });
}

async function clickButton(label: string) {
  const btn = findButton(label);
  if (!btn) throw new Error(`Button not found: ${label}`);
  await act(async () => btn.click());
  await settle();
}

beforeEach(() => {
  container = document.createElement('div');
  document.body.appendChild(container);
  root = createRoot(container);
  client = createQueryClient();
  currentLocation = '/host';
  auth = {
    authLoading: false,
    forcedSignOutCount: 0,
    offlineUserId: null,
    session: null,
    user: { id: 'u1' },
    getUserId: () => 'u1',
    dbProfile: null,
    dbStudio: approvedStudio,
    refreshProfileAndStudio: vi.fn(),
  } as unknown as AuthFakeValue;

  for (const m of Object.values(mocks)) m.mockReset();
  mocks.fetchMyStudio.mockResolvedValue({
    studio: approvedStudio,
    error: null,
  });
  mocks.fetchSummaries.mockResolvedValue({
    summariesByListingId: {},
    error: null,
  });
  mocks.fetchMyStudioListings.mockResolvedValue({
    studio: approvedStudio,
    listings: [publishedWorkshop, readyDraftWorkshop],
    error: null,
  });
});

afterEach(() => {
  act(() => root.unmount());
  container.remove();
});

describe('HostDashboardPage: Draft/Published lifecycle (#195)', () => {
  it('renders All | Published | Drafts tabs, Draft/Published badges, and removes Pause buttons', async () => {
    await mountDashboard();

    const tabs = [...container.querySelectorAll('[role="tab"]')].map(
      (t) => t.textContent,
    );
    expect(tabs).toEqual(['All2', 'Published1', 'Drafts1']);

    const body = container.textContent ?? '';
    expect(body).toContain('Draft');
    expect(body).toContain('Published');
    expect(body).not.toContain('Paused');

    expect(
      container.querySelector('[aria-label="Pause Wheel Throwing"]'),
    ).toBeNull();
    expect(
      container.querySelector('[aria-label="Publish Wheel Throwing"]'),
    ).toBeNull();
    expect(
      container.querySelector('[aria-label="Publish Matcha Bowl Draft"]'),
    ).not.toBeNull();

    await clickButton('Drafts');
    expect(container.textContent).toContain('Matcha Bowl Draft');
    expect(container.textContent).not.toContain('Wheel Throwing');

    await clickButton('Published');
    expect(container.textContent).toContain('Wheel Throwing');
    expect(container.textContent).not.toContain('Matcha Bowl Draft');
  });

  it('shows Draft-specific empty states when Drafts or Published tab has no listings', async () => {
    mocks.fetchMyStudioListings.mockResolvedValue({
      studio: approvedStudio,
      listings: [publishedWorkshop],
      error: null,
    });
    await mountDashboard();
    await clickButton('Drafts');
    expect(container.textContent).toContain('No draft workshops');
    expect(container.textContent).not.toContain('paused');
  });

  it('shows Published-specific empty state when only Drafts exist', async () => {
    mocks.fetchMyStudioListings.mockResolvedValue({
      studio: approvedStudio,
      listings: [readyDraftWorkshop],
      error: null,
    });
    await mountDashboard();
    await clickButton('Published');
    expect(container.textContent).toContain('No published workshops');
    expect(container.textContent).toContain(
      'Publish a draft or create a new workshop to go live.',
    );
  });

  it('blocks publishing an incomplete Draft (0 sessions) and links to the wizard step', async () => {
    mocks.fetchMyStudioListings.mockResolvedValue({
      studio: approvedStudio,
      listings: [incompleteZeroSessionDraft],
      error: null,
    });
    await mountDashboard();

    await clickButton('Publish Wheel Throwing (Copy)');

    expect(mocks.toggle).not.toHaveBeenCalled();
    const alert = container.querySelector('[role="alert"]');
    expect(alert?.textContent).toContain(
      'Add at least 1 upcoming session date and time.',
    );
    const link = alert?.querySelector('a');
    expect(link?.getAttribute('href')).toBe('/host/clay-copy/edit?step=2');
  });

  it('blocks publishing a 0-photo Draft and links to Step 1', async () => {
    mocks.fetchMyStudioListings.mockResolvedValue({
      studio: approvedStudio,
      listings: [incompleteZeroPhotoDraft],
      error: null,
    });
    await mountDashboard();

    await clickButton('Publish Blank Draft');

    expect(mocks.toggle).not.toHaveBeenCalled();
    const alert = container.querySelector('[role="alert"]');
    expect(alert?.textContent).toContain('Add at least 1 photo.');
    expect(alert?.querySelector('a')?.getAttribute('href')).toBe(
      '/host/blank-draft/edit?step=1',
    );
  });

  it('blocks publishing a paid Draft when the Studio is unverified', async () => {
    const unverifiedPaidDraft = {
      ...readyDraftWorkshop,
      price: 900,
      promptPayQr: { qrImageUrl: 'https://img.test/qr.png' },
    };
    auth = { ...auth, dbStudio: unverifiedStudio } as AuthFakeValue;
    mocks.fetchMyStudioListings.mockResolvedValue({
      studio: unverifiedStudio,
      listings: [unverifiedPaidDraft],
      error: null,
    });
    await mountDashboard();

    await clickButton('Publish Matcha Bowl Draft');

    expect(mocks.toggle).not.toHaveBeenCalled();
    const alert = container.querySelector('[role="alert"]');
    expect(alert?.textContent).toContain('Studio must be verified');
    expect(alert?.querySelector('a')?.getAttribute('href')).toBe(
      '/host/matcha-bowl-draft/edit?step=2',
    );
  });

  it('publishes a complete Draft using Studio default location and drops Publish button', async () => {
    mocks.fetchMyStudioListings.mockResolvedValue({
      studio: approvedStudio,
      listings: [readyDraftWorkshop],
      error: null,
    });
    mocks.toggle.mockResolvedValue({
      listing: { ...readyDraftWorkshop, status: 'published' },
      error: null,
    });
    await mountDashboard();

    await clickButton('Publish Matcha Bowl Draft');

    expect(mocks.toggle).toHaveBeenCalledWith('l-ready', 'published');
    expect(
      container.querySelector('[aria-label="Publish Matcha Bowl Draft"]'),
    ).toBeNull();
    expect(mocks.invalidateListingCache).toHaveBeenCalledWith(
      'matcha-bowl-draft',
    );
    expect(mocks.showToast).toHaveBeenCalledWith(
      'Workshop published to Discover',
    );
  });
});

describe('HostDashboardPage: 1-tap Duplicate & Delete modal copy (#195)', () => {
  it('duplicates a listing, shows pending state, stores copy in cache, and navigates to ?step=2', async () => {
    await mountDashboard();

    const dupRequest = deferred<{
      listing: Listing | null;
      error: string | null;
    }>();
    mocks.duplicate.mockReturnValue(dupRequest.promise);

    await openCardMenu('Wheel Throwing');
    const dupBtn = container.querySelector(
      '[aria-label="Duplicate Wheel Throwing"]',
    ) as HTMLButtonElement;
    expect(dupBtn).not.toBeNull();

    await act(async () => dupBtn.click());

    await openCardMenu('Wheel Throwing');
    const busyDupBtn = container.querySelector(
      '[aria-label="Duplicate Wheel Throwing"]',
    ) as HTMLButtonElement;
    expect(busyDupBtn.disabled).toBe(true);
    expect(busyDupBtn.textContent).toContain('Duplicating');
    expect(mocks.duplicate).toHaveBeenCalledWith('l-pub', {
      queryClient: client,
      userId: 'u1',
    });

    const copied: Listing = {
      ...publishedWorkshop,
      id: 'l-copy',
      slug: 'wheel-throwing-copy',
      title: 'Wheel Throwing (Copy)',
      status: 'paused',
      slots: {},
      sessions: [],
    };
    mocks.fetchMyStudioListings.mockResolvedValue({
      studio: approvedStudio,
      listings: [copied, publishedWorkshop, readyDraftWorkshop],
      error: null,
    });
    await act(async () => {
      dupRequest.resolve({ listing: copied, error: null });
    });
    await settle();

    expect(currentLocation).toBe('/host/wheel-throwing-copy/edit?step=2');
    const cached = client.getQueryData<{ listings: Listing[] }>(
      queryKeys.hostListings('u1'),
    );
    expect(cached?.listings.some((l) => l.id === 'l-copy')).toBe(true);
  });

  it('shows an inline error notice and stays on /host if duplication fails', async () => {
    await mountDashboard();
    mocks.duplicate.mockResolvedValue({
      listing: null,
      error: 'Unable to clone workshop right now.',
    });

    await openCardMenu('Wheel Throwing');
    await clickButton('Duplicate Wheel Throwing');

    expect(currentLocation).toBe('/host');
    const alert = container.querySelector('[role="alert"]');
    expect(alert?.textContent).toContain('Unable to duplicate workshop.');
    expect(mocks.showToast).toHaveBeenCalledWith(
      'Unable to duplicate workshop.',
    );
    await openCardMenu('Wheel Throwing');
    expect(
      (
        container.querySelector(
          '[aria-label="Duplicate Wheel Throwing"]',
        ) as HTMLButtonElement
      ).disabled,
    ).toBe(false);
  });

  it('updates DeleteListingModal copy to avoid suggesting pausing', async () => {
    await mountDashboard();

    await openCardMenu('Matcha Bowl Draft');
    await clickButton('Delete Matcha Bowl Draft');
    const dialog = container.querySelector('[role="dialog"]');
    expect(dialog?.textContent).toContain('draft workshop');
    expect(dialog?.textContent).not.toMatch(/pause/i);

    await clickButton('KEEP WORKSHOP');
    expect(container.querySelector('[role="dialog"]')).toBeNull();
  });

  it('names what blocks a delete and offers no delete button (#693)', async () => {
    mocks.fetchSummaries.mockResolvedValue({
      summariesByListingId: {
        'l-ready': {
          pendingSlipsCount: 1,
          refundPendingCount: 2,
          upcomingConfirmedCount: 1,
        },
      },
      error: null,
    });
    await mountDashboard();

    await openCardMenu('Matcha Bowl Draft');
    await clickButton('Delete Matcha Bowl Draft');
    const text = container.querySelector('[role="dialog"]')?.textContent;
    expect(text).toContain('You cannot delete this workshop yet');
    expect(text).toContain('1 booking waits for verification');
    expect(text).toContain('You owe 2 refunds');
    expect(text).toContain('1 confirmed booking is for a session');
    expect(text).not.toContain('DELETE WORKSHOP');
  });
});

describe('HostDashboardPage: share a Listing schedule (#807)', () => {
  const label = 'Share the schedule of Wheel Throwing';
  const url = `${window.location.origin}/listings/wheel-throwing/book`;

  beforeEach(() => {
    mocks.fetchMyStudioListings.mockResolvedValue({
      studio: approvedStudio,
      listings: [
        {
          ...publishedWorkshop,
          sessions: [{ startsAt: '2099-03-10T07:00:00Z', status: 'open' }],
        },
        readyDraftWorkshop,
      ],
      error: null,
    });
  });

  afterEach(() => vi.unstubAllGlobals());

  async function shareWith(stub: Record<string, unknown>) {
    vi.stubGlobal('navigator', stub);
    await mountDashboard();
    await openCardMenu('Wheel Throwing');
    await clickButton(label);
  }

  it('shows one share button, on the Listing with upcoming Sessions', async () => {
    await mountDashboard();
    await openCardMenu('Wheel Throwing');
    expect(
      container.querySelectorAll('[aria-label^="Share the schedule"]'),
    ).toHaveLength(1);
    await openCardMenu('Matcha Bowl Draft');
    expect(
      container.querySelectorAll('[aria-label^="Share the schedule"]'),
    ).toHaveLength(1);
  });

  it('shares the date step URL with the Listing title', async () => {
    const share = vi.fn().mockResolvedValue(undefined);
    await shareWith({ share });
    expect(share).toHaveBeenCalledWith({ title: 'Wheel Throwing', url });
    expect(mocks.showToast).not.toHaveBeenCalled();
    expect(vi.mocked(track)).toHaveBeenCalledWith('schedule_shared', {
      target: 'listing',
      result: 'shared',
    });
  });

  it('says so when the link is copied', async () => {
    const writeText = vi.fn().mockResolvedValue(undefined);
    await shareWith({ clipboard: { writeText } });
    expect(writeText).toHaveBeenCalledWith(url);
    expect(mocks.showToast).toHaveBeenCalledWith('Link copied');
    expect(vi.mocked(track)).toHaveBeenCalledWith('schedule_shared', {
      target: 'listing',
      result: 'copied',
    });
  });

  it('does nothing when the share sheet is closed', async () => {
    const share = vi
      .fn()
      .mockRejectedValue(new DOMException('closed', 'AbortError'));
    vi.mocked(track).mockClear();
    await shareWith({ share });
    expect(mocks.showToast).not.toHaveBeenCalled();
    expect(container.textContent).not.toContain(url);
    expect(track).not.toHaveBeenCalled();
  });

  it('shows the link when it cannot be copied', async () => {
    const writeText = vi.fn().mockRejectedValue(new Error('denied'));
    await shareWith({ clipboard: { writeText } });
    expect(container.textContent).toContain(url);
    expect(mocks.showToast).not.toHaveBeenCalled();
  });
});

async function shareStudioLink() {
  await clickButton('Share the Studio Schedule');
  await clickButton('Share link');
}

describe('HostStudioProfilePage: share the Studio Schedule (#808)', () => {
  const label = 'Share the Studio Schedule';
  const url = `${window.location.origin}/studios/ari-clay-studio`;
  const paidWorkshop: Listing = { ...publishedWorkshop, price: 900 };

  afterEach(() => vi.unstubAllGlobals());

  const shareButton = () =>
    container.querySelector<HTMLButtonElement>(`[aria-label="${label}"]`);

  async function mountStudioWith(listings: Listing[], studio = approvedStudio) {
    auth = { ...auth, dbStudio: studio } as AuthFakeValue;
    mocks.fetchMyStudio.mockResolvedValue({ studio, error: null });
    mocks.fetchMyStudioListings.mockResolvedValue({
      studio,
      listings,
      error: null,
    });
    await mountRoute('/host/studio');
  }

  it.each([
    ['a Free Listing while approved', publishedWorkshop, approvedStudio],
    ['a Free Listing while unverified', publishedWorkshop, unverifiedStudio],
    ['a Paid Listing while approved', paidWorkshop, approvedStudio],
  ])('shows the icon with %s', async (_name, listing, studio) => {
    await mountStudioWith([listing], studio);
    expect(shareButton()).not.toBeNull();
  });

  it.each([
    ['only Drafts', [readyDraftWorkshop], approvedStudio],
    ['no Listings', [], approvedStudio],
    ['only Paid Listings while not approved', [paidWorkshop], unverifiedStudio],
  ])('hides the icon with %s', async (_name, listings, studio) => {
    await mountStudioWith(listings, studio);
    expect(shareButton()).toBeNull();
  });

  it('shares the Studio Schedule URL with the Studio name and stays on Studio Profile', async () => {
    const share = vi.fn().mockResolvedValue(undefined);
    vi.stubGlobal('navigator', { share });
    await mountStudioWith([publishedWorkshop]);
    expect(shareButton()?.closest('a')).toBeNull();

    await shareStudioLink();

    expect(share).toHaveBeenCalledWith({ title: 'Ari Clay Studio', url });
    expect(vi.mocked(track)).toHaveBeenCalledWith('schedule_shared', {
      target: 'studio',
      result: 'shared',
    });
    expect(currentLocation).toBe('/host/studio');
  });

  it('opens a menu first and shares nothing yet (#847)', async () => {
    const share = vi.fn().mockResolvedValue(undefined);
    vi.stubGlobal('navigator', { share });
    await mountStudioWith([publishedWorkshop]);

    await clickButton(label);

    const dialog = document.querySelector('[role="dialog"]');
    expect(dialog?.textContent).toContain('Share your schedule');
    expect(dialog?.textContent).toContain('Share link');
    expect(dialog?.textContent).toContain('Copy as text');
    expect(dialog?.textContent).toContain('Make an image');
    expect(share).not.toHaveBeenCalled();
  });

  it('copies the URL when there is no share sheet', async () => {
    const writeText = vi.fn().mockResolvedValue(undefined);
    vi.stubGlobal('navigator', { clipboard: { writeText } });
    await mountStudioWith([publishedWorkshop]);

    await shareStudioLink();

    expect(writeText).toHaveBeenCalledWith(url);
    expect(mocks.showToast).toHaveBeenCalledWith('Link copied');
  });

  it('shows the URL when it cannot be copied', async () => {
    const writeText = vi.fn().mockRejectedValue(new Error('denied'));
    vi.stubGlobal('navigator', { clipboard: { writeText } });
    await mountStudioWith([publishedWorkshop]);

    await shareStudioLink();

    expect(container.textContent).toContain(url);
  });

  it('opens the Studio profile from the Studio card on the dashboard', async () => {
    mocks.fetchMyStudioListings.mockResolvedValue({
      studio: approvedStudio,
      listings: [publishedWorkshop],
      error: null,
    });
    await mountDashboard();
    await act(async () =>
      container
        .querySelector<HTMLAnchorElement>('a[href="/host/studio"]')
        ?.click(),
    );
    await settle();
    expect(container.querySelector('h1')?.textContent).toContain(
      'Studio Profile',
    );
  });
});
