// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, createElement } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { QueryClientProvider, type QueryClient } from '@tanstack/react-query';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { createQueryClient } from '../../src/lib/queryClient';
import { queryKeys } from '../../src/lib/queryKeys';
import { partialOf } from '../../src/lib/queryResult';
import { storeSavedStudio } from '../../src/lib/hostQueries';
import type { StudioRow } from '../../src/lib/supabase';
import { AuthFake, type AuthFakeValue } from './fakes/authFake';
import { makeWorkshop } from './fixtures';

(
  globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }
).IS_REACT_ACT_ENVIRONMENT = true;

const savedProfile = vi.hoisted(() => ({
  current: { name: 'Host', teachingCategories: [] } as Record<string, unknown>,
}));

const mocks = vi.hoisted(() => ({
  fetchMyStudio: vi.fn(),
  fetchMyListingBySlug: vi.fn(),
  fetchMyStudioListings: vi.fn(),
  fetchSummaries: vi.fn(),
  toggle: vi.fn(),
  duplicate: vi.fn(),
  remove: vi.fn(),
  updateListing: vi.fn(),
  updateStudioProfile: vi.fn(),
  invalidateListingCache: vi.fn(),
  showToast: vi.fn(),
  submit: vi.fn(),
}));

vi.mock('../../src/services/analytics', () => ({ track: vi.fn() }));
vi.mock('../../src/services/studioService', () => ({
  fetchMyStudio: mocks.fetchMyStudio,
  submitStudioVerification: mocks.submit,
}));
vi.mock('../../src/services/hostListingsService', () => ({
  fetchMyListingBySlug: mocks.fetchMyListingBySlug,
  fetchMyStudioListings: mocks.fetchMyStudioListings,
  toggleListingStatus: mocks.toggle,
  duplicateListing: mocks.duplicate,
  deleteListing: mocks.remove,
  createListingWithSessions: vi.fn(),
  updateListingWithSessions: mocks.updateListing,
  uploadListingAsset: vi.fn(),
}));
vi.mock('../../src/services/hostGuestsService', () => ({
  fetchHostStudioBookingSummaries: mocks.fetchSummaries,
}));
vi.mock('../../src/services/listingPrefetch', () => ({
  invalidateListingCache: mocks.invalidateListingCache,
}));
vi.mock('../../src/store/appStore', () => ({
  useAppStore: () => ({
    profile: savedProfile.current,
    showToast: mocks.showToast,
    updateStudioProfile: mocks.updateStudioProfile,
  }),
}));
vi.mock('../../src/components/NavDrawer', () => ({ NavDrawer: () => null }));

import HostDashboardPage from '../../src/pages/host/HostDashboardPage';
import HostListingFormPage from '../../src/pages/host/HostListingFormPage';
import HostStudioProfilePage from '../../src/pages/host/HostStudioProfilePage';
import HostVerifyPage from '../../src/pages/host/HostVerifyPage';

const studio = {
  id: 's1',
  owner_id: 'u1',
  name: 'Ari Clay',
  bio: 'Clay',
  primary_neighborhood: 'Ari',
  verification_status: 'approved',
  teaching_categories: [],
} as unknown as StudioRow;

const listingA = makeWorkshop({
  id: 'l1',
  slug: 'a',
  title: 'Clay A',
  status: 'published',
  isHostCreated: true,
});
const listingB = makeWorkshop({
  id: 'l2',
  slug: 'b',
  title: 'Clay B',
  status: 'published',
  isHostCreated: true,
});

const baseAuth = {
  authLoading: false,
  forcedSignOutCount: 0,
  offlineUserId: null,
  session: null,
  user: { id: 'u1' },
  getUserId: () => 'u1',
  dbProfile: null,
  dbStudio: studio,
  refreshProfileAndStudio: vi.fn(),
} as unknown as AuthFakeValue;

let auth: AuthFakeValue;
let container: HTMLDivElement;
let root: Root;
let client: QueryClient;

async function settle() {
  await act(async () => {
    for (let i = 0; i < 5; i += 1) await new Promise((r) => setTimeout(r, 0));
  });
}

async function mount(path: string) {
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
            { initialEntries: [path] },
            createElement(
              Routes,
              null,
              createElement(Route, {
                path: '/host',
                element: createElement(HostDashboardPage),
              }),
              createElement(Route, {
                path: '/host/:slug/edit',
                element: createElement(HostListingFormPage),
              }),
              createElement(Route, {
                path: '/host/new',
                element: createElement(HostListingFormPage),
              }),
              createElement(Route, {
                path: '/host/verify',
                element: createElement(HostVerifyPage),
              }),
              createElement(Route, {
                path: '/host/studio',
                element: createElement(HostStudioProfilePage),
              }),
            ),
          ),
        ),
      ),
    ),
  );
  await settle();
}

const text = () => container.textContent ?? '';

async function refresh() {
  await act(async () => void client.invalidateQueries());
  await settle();
}

async function type(selector: string, value: string) {
  const el = container.querySelector(selector) as HTMLInputElement;
  await act(async () => {
    Object.getOwnPropertyDescriptor(
      HTMLInputElement.prototype,
      'value',
    )!.set!.call(el, value);
    el.dispatchEvent(new Event('input', { bubbles: true }));
  });
}

const value = (selector: string) =>
  (container.querySelector(selector) as HTMLInputElement).value;

async function click(label: string) {
  const el = [...container.querySelectorAll('button')].find(
    (b) => (b.getAttribute('aria-label') ?? b.textContent) === label,
  );
  if (!el) throw new Error(`No button: ${label}`);
  await act(async () => el.click());
  await settle();
}

function deferred<T>() {
  let resolve!: (v: T) => void;
  const promise = new Promise<T>((r) => (resolve = r));
  return { promise, resolve };
}

const listingsOk = (listings = [listingA, listingB]) => ({
  studio,
  listings,
  error: null,
});

beforeEach(() => {
  container = document.createElement('div');
  document.body.appendChild(container);
  root = createRoot(container);
  client = createQueryClient();
  savedProfile.current = {
    id: 'u1',
    name: 'Host',
    teachingCategories: [],
  };
  auth = { ...baseAuth, refreshProfileAndStudio: vi.fn() } as AuthFakeValue;
  Element.prototype.scrollIntoView = () => {};
  for (const m of Object.values(mocks)) m.mockReset();
  mocks.fetchMyStudio.mockResolvedValue({ studio, error: null });
  mocks.fetchMyStudioListings.mockResolvedValue(listingsOk());
  mocks.fetchSummaries.mockResolvedValue({
    summariesByListingId: {},
    error: null,
  });
  mocks.fetchMyListingBySlug.mockImplementation(async (slug: string) => ({
    studio,
    listing: slug === 'a' ? { ...listingA } : { ...listingB },
    error: null,
  }));
  mocks.submit.mockResolvedValue({ studio: null, error: 'unused' });
});

afterEach(() => {
  act(() => root.unmount());
  container.remove();
});

const TITLE = '#wizard-workshop-title';
const NAME = '#studio-profile-name';

describe('Host Studio: Listing form on queries', () => {
  it('keeps what the Host typed when the Listing is read again', async () => {
    await mount('/host/a/edit');
    expect(value(TITLE)).toBe('Clay A');
    await type(TITLE, 'Typed title');
    mocks.fetchMyListingBySlug.mockResolvedValue({
      studio,
      listing: { ...listingA, title: 'Server title' },
      error: null,
    });
    await refresh();
    expect(mocks.fetchMyListingBySlug).toHaveBeenCalledTimes(2);
    expect(value(TITLE)).toBe('Typed title');
  });

  it('waits for a fresh read and never fills from the cached Listing', async () => {
    client.setQueryData(queryKeys.hostListing('u1', 'a'), {
      studio,
      listing: { ...listingA, title: 'Cached title' },
    });
    const read = deferred<unknown>();
    mocks.fetchMyListingBySlug.mockReturnValue(read.promise);
    await mount('/host/a/edit');
    expect(text()).toContain('Loading workshop...');
    expect(value(TITLE)).toBe('');
    await act(async () =>
      read.resolve({
        studio,
        listing: { ...listingA, title: 'Fresh title' },
        error: null,
      }),
    );
    await settle();
    expect(text()).not.toContain('Loading workshop...');
    expect(value(TITLE)).toBe('Fresh title');
  });

  it('keeps the form and the typed values when a refresh fails', async () => {
    await mount('/host/a/edit');
    await type(TITLE, 'Typed title');
    mocks.fetchMyListingBySlug.mockResolvedValue({
      studio: null,
      listing: null,
      error: 'boom',
    });
    await refresh();
    expect(text()).not.toContain('Workshop not found');
    expect(text()).not.toContain('Loading workshop...');
    expect(value(TITLE)).toBe('Typed title');
  });

  it('shows Workshop not found when the first read fails, as before', async () => {
    mocks.fetchMyListingBySlug.mockResolvedValue({
      studio,
      listing: null,
      error: 'boom',
    });
    await mount('/host/a/edit');
    expect(text()).toContain('Workshop not found');
  });

  it('keeps the shared key shape { studio, listing } and the Studio that came with an error', async () => {
    await mount('/host/a/edit');
    expect(client.getQueryData(queryKeys.hostListing('u1', 'a'))).toEqual({
      studio,
      listing: listingA,
    });
    mocks.fetchMyListingBySlug.mockResolvedValue({
      studio,
      listing: null,
      error: 'boom',
    });
    await refresh();
    const state = client.getQueryState(queryKeys.hostListing('u1', 'a'));
    expect(state?.data).toEqual({ studio, listing: listingA });
    expect(partialOf(state?.error)).toEqual({
      studio,
      listing: null,
    });
  });

  it('updates the Host Studio list and the open Listing after a save', async () => {
    await mount('/host');
    expect(text()).toContain('Clay A');
    mocks.updateListing.mockResolvedValue({
      listing: { ...listingA, title: 'Saved title' },
      error: null,
    });
    // The Dashboard stays mounted behind: one shared cache entry per read
    await act(async () => {
      const { storeSavedListing } = await import('../../src/lib/hostQueries');
      await storeSavedListing(client, 'u1', {
        ...listingA,
        title: 'Saved title',
      });
    });
    await settle();
    expect(text()).toContain('Saved title');
    expect(text()).not.toContain('Clay A');
  });
});

describe('Host Studio: Studio Profile on queries', () => {
  it('keeps what the Host typed when the Studio is read again', async () => {
    await mount('/host/studio');
    expect(value(NAME)).toBe('Ari Clay');
    await type(NAME, 'Typed name');
    mocks.fetchMyStudio.mockResolvedValue({
      studio: { ...studio, name: 'Server name' },
      error: null,
    });
    await refresh();
    expect(mocks.fetchMyStudio).toHaveBeenCalledTimes(2);
    expect(value(NAME)).toBe('Typed name');
  });

  it('keeps the form and the typed values when a refresh fails', async () => {
    await mount('/host/studio');
    await type(NAME, 'Typed name');
    mocks.fetchMyStudio.mockResolvedValue({ studio: null, error: 'boom' });
    await refresh();
    expect(container.querySelector('form')).not.toBeNull();
    expect(text()).toContain('Something went wrong. Please try again.');
    expect(value(NAME)).toBe('Typed name');
  });

  it('shows the saved Studio on the Host Studio screen, not the old one', async () => {
    await mount('/host');
    const saved = { ...studio, name: 'Saved Studio' };
    await act(async () => {
      await storeSavedStudio(client, 'u1', saved);
    });
    await settle();
    expect(text()).toContain('Saved Studio');
    expect(text()).not.toContain('Ari Clay');
  });

  it('writes nothing for a User who signed out while the save was pending', async () => {
    const save = deferred<unknown>();
    mocks.updateStudioProfile.mockReturnValue(save.promise);
    await mount('/host/studio');
    await act(async () => {
      container
        .querySelector('form')!
        .dispatchEvent(
          new Event('submit', { bubbles: true, cancelable: true }),
        );
    });
    // The User signs out: the screen is gone and the auth provider drops the User's queries
    act(() => root.unmount());
    root = createRoot(container);
    client.removeQueries({ queryKey: ['user', 'u1'] });
    await act(async () =>
      save.resolve({ studio: { ...studio, name: 'Saved' }, error: null }),
    );
    await settle();
    expect(
      client.getQueryCache().findAll({ queryKey: ['user', 'u1'] }),
    ).toEqual([]);
  });

  it('ignores an older read that finishes after a save', async () => {
    const older = deferred<unknown>();
    mocks.fetchMyStudio.mockReturnValue(older.promise);
    const read = client.fetchQuery({
      queryKey: queryKeys.hostStudio('u1'),
      queryFn: () => older.promise as Promise<{ studio: StudioRow }>,
    });
    read.catch(() => {});
    client.setQueryData(queryKeys.hostStudio('u1'), { studio });
    await storeSavedStudio(client, 'u1', { ...studio, name: 'Saved' });
    older.resolve({ studio: { ...studio, name: 'Old' } });
    await settle();
    expect(
      (client.getQueryData(queryKeys.hostStudio('u1')) as { studio: StudioRow })
        .studio.name,
    ).toBe('Saved');
  });
});

describe('Host Studio: Dashboard on queries', () => {
  it('shows the cached list at once and reads again in the background', async () => {
    await mount('/host');
    act(() => root.unmount());
    root = createRoot(container);
    const read = deferred<unknown>();
    mocks.fetchMyStudioListings.mockReturnValue(read.promise);
    await mount('/host');
    expect(text()).toContain('Clay A');
    expect(text()).not.toContain('Loading your Host Studio...');
    await act(async () =>
      read.resolve(listingsOk([{ ...listingA, title: 'Newer A' }])),
    );
    await settle();
    expect(text()).toContain('Newer A');
  });

  it('publishes a valid Draft at once and still refreshes Discover', async () => {
    const draftClay = makeWorkshop({
      id: 'l-draft',
      slug: 'draft-clay',
      title: 'Draft Clay',
      status: 'paused',
      price: 0,
      youthAllowed: false,
      categories: ['Craft'],
      about: {
        intro: 'Hands-on clay',
        steps: [],
        included: [],
        goodToKnow: [],
      },
      googleMapsUrl: 'https://maps.app.goo.gl/ari',
      images: [
        { url: 'a.jpg', alt: 'A' },
        { url: 'b.jpg', alt: 'B' },
        { url: 'c.jpg', alt: 'C' },
      ],
      slots: { '2099-01-01': ['10:00'] },
      isHostCreated: true,
    });
    mocks.fetchMyStudioListings.mockResolvedValue(
      listingsOk([draftClay, listingB]),
    );
    await mount('/host');
    expect(container.querySelector('[aria-label="Pause Clay B"]')).toBeNull();
    mocks.toggle.mockResolvedValue({
      listing: { ...draftClay, status: 'published' },
      error: null,
    });
    await click('Publish Draft Clay');
    expect(
      container.querySelector('[aria-label="Publish Draft Clay"]'),
    ).toBeNull();
    expect(
      container.querySelector('[aria-label="Pause Draft Clay"]'),
    ).toBeNull();
    expect(mocks.invalidateListingCache).toHaveBeenCalledWith('draft-clay');
    expect(mocks.showToast).toHaveBeenCalledWith(
      'Workshop published to Discover',
    );
  });

  it('removes a deleted Listing and refreshes Discover', async () => {
    mocks.fetchMyStudioListings.mockResolvedValue(
      listingsOk([{ ...listingA, status: 'paused' }, listingB]),
    );
    await mount('/host');
    mocks.remove.mockResolvedValue({ error: null });
    await click('More options');
    await click('Delete Clay A');
    await click('DELETE WORKSHOP');
    expect(text()).not.toContain('Clay A');
    expect(text()).toContain('Clay B');
    expect(mocks.invalidateListingCache).toHaveBeenCalledWith('a');
  });

  it('still shows the Listings when the booking summaries fail', async () => {
    mocks.fetchSummaries.mockResolvedValue({
      summariesByListingId: {},
      error: 'summaries down',
    });
    await mount('/host');
    expect(text()).toContain('Clay A');
    expect(text()).toContain('Clay B');
    expect(text()).not.toContain('Loading your Host Studio...');
  });

  it('shows the error and the Studio prompt when the Listings read fails', async () => {
    mocks.fetchMyStudioListings.mockResolvedValue({
      studio: null,
      listings: [],
      error: 'listings down',
    });
    await mount('/host');
    expect(text()).toContain(
      'Could not load your workshops. Please try again.',
    );
    expect(mocks.fetchSummaries).not.toHaveBeenCalled();
  });
});

describe('Host Studio: a failed first read, then a new read', () => {
  async function reopen(path: string) {
    act(() => root.unmount());
    root = createRoot(container);
    await mount(path);
  }

  it('Listing form shows loading, not "not found", while the new read runs', async () => {
    mocks.fetchMyListingBySlug.mockResolvedValue({
      studio,
      listing: null,
      error: 'boom',
    });
    await mount('/host/a/edit');
    expect(text()).toContain('Workshop not found');
    const read = deferred<unknown>();
    mocks.fetchMyListingBySlug.mockReturnValue(read.promise);
    await refresh();
    expect(text()).toContain('Loading workshop...');
    expect(text()).not.toContain('Workshop not found');
    await act(async () =>
      read.resolve({ studio, listing: { ...listingA }, error: null }),
    );
    await settle();
    expect(value(TITLE)).toBe('Clay A');
  });

  it('every screen shows loading when reopened after a failed first read', async () => {
    const failing = {
      studio: null,
      listings: [],
      listing: null,
      error: 'boom',
    };
    mocks.fetchMyStudioListings.mockResolvedValue(failing);
    mocks.fetchMyStudio.mockResolvedValue(failing);
    mocks.fetchMyListingBySlug.mockResolvedValue(failing);
    const cases: Array<[string, string]> = [
      ['/host', 'Loading your Host Studio...'],
      ['/host/studio', 'Loading your Host Studio...'],
      ['/host/a/edit', 'Loading workshop...'],
    ];
    for (const [path, loading] of cases) {
      await mount(path);
      const read = deferred<unknown>();
      mocks.fetchMyStudioListings.mockReturnValue(read.promise);
      mocks.fetchMyStudio.mockReturnValue(read.promise);
      mocks.fetchMyListingBySlug.mockReturnValue(read.promise);
      await reopen(path);
      expect(text()).toContain(loading);
      expect(text()).not.toContain('Workshop not found');
      expect(text()).not.toContain('Set up your Studio');
      await act(async () => read.resolve(failing));
      await settle();
      mocks.fetchMyStudioListings.mockResolvedValue(failing);
      mocks.fetchMyStudio.mockResolvedValue(failing);
      mocks.fetchMyListingBySlug.mockResolvedValue(failing);
    }
  });
});

const hostInputs = () =>
  [...container.querySelectorAll('input')].map((i) => i.value);
const studioKey = () => queryKeys.hostStudio('u1');

describe('Host Studio: forms fill only from a real read', () => {
  it('a Studio save during the first read of an opened Listing does not fill the form from the old Listing', async () => {
    client.setQueryData(queryKeys.hostListing('u1', 'a'), {
      studio,
      listing: { ...listingA, title: 'OLD cached title' },
    });
    const read = deferred<unknown>();
    mocks.fetchMyListingBySlug.mockReturnValue(read.promise);
    await mount('/host/a/edit');
    expect(text()).toContain('Loading workshop...');
    await act(async () => {
      await storeSavedStudio(client, 'u1', { ...studio, name: 'Renamed' });
    });
    await act(async () =>
      read.resolve({
        studio,
        listing: { ...listingA, title: 'FRESH title' },
        error: null,
      }),
    );
    await settle();
    expect(value(TITLE)).toBe('FRESH title');
  });

  it('saving another Listing during the first read does not open the gate either', async () => {
    client.setQueryData(queryKeys.hostListing('u1', 'a'), {
      studio,
      listing: { ...listingA, title: 'OLD cached title' },
    });
    const read = deferred<unknown>();
    mocks.fetchMyListingBySlug.mockReturnValue(read.promise);
    await mount('/host/a/edit');
    const { storeSavedListing } = await import('../../src/lib/hostQueries');
    await act(async () => {
      await storeSavedListing(client, 'u1', {
        ...listingA,
        title: 'Saved elsewhere',
      });
    });
    expect(text()).toContain('Loading workshop...');
    await act(async () =>
      read.resolve({
        studio,
        listing: { ...listingA, title: 'FRESH title' },
        error: null,
      }),
    );
    await settle();
    expect(value(TITLE)).toBe('FRESH title');
  });

  it('the new Listing form uses the Studio of the first read, not the cached one', async () => {
    client.setQueryData(studioKey(), {
      studio: {
        ...studio,
        name: 'OLD cached',
        default_google_maps_url: 'https://maps.app.goo.gl/old',
      },
    });
    const fresh = {
      ...studio,
      name: 'NEW name',
      default_google_maps_url: 'https://maps.app.goo.gl/new',
    };
    auth = { ...auth, dbStudio: fresh } as AuthFakeValue;
    mocks.fetchMyStudio.mockResolvedValue({ studio: fresh, error: null });
    await mount('/host/new');
    expect(text()).not.toContain('OLD cached');
    expect(text()).not.toContain('https://maps.app.goo.gl/old');
    expect(text()).toContain('NEW name');
  });

  it('the new Listing form uses the auth provider Studio when the read fails', async () => {
    client.setQueryData(studioKey(), {
      studio: {
        ...studio,
        name: 'OLD cached',
        default_google_maps_url: 'https://maps.app.goo.gl/old',
      },
    });
    auth = {
      ...auth,
      dbStudio: {
        ...studio,
        name: 'Provider name',
        default_google_maps_url: 'https://maps.app.goo.gl/provider',
      },
    } as AuthFakeValue;
    mocks.fetchMyStudio.mockResolvedValue({ studio: null, error: 'boom' });
    await mount('/host/new');
    expect(text()).toContain('Provider name');
    expect(text()).not.toContain('OLD cached');
    expect(text()).not.toContain('https://maps.app.goo.gl/old');
  });

  it('Host Verification fills the link from the first read, not the cached one', async () => {
    const rejected = (link: string) =>
      ({
        ...studio,
        verification_status: 'rejected',
        verification_link: link,
      }) as unknown as StudioRow;
    client.setQueryData(studioKey(), {
      studio: rejected('https://old.example'),
    });
    auth = {
      ...auth,
      dbStudio: rejected('https://provider.example'),
    } as AuthFakeValue;
    mocks.fetchMyStudio.mockResolvedValue({
      studio: rejected('https://new.example'),
      error: null,
    });
    await mount('/host/verify');
    expect(hostInputs()).toContain('https://new.example');
    expect(hostInputs()).not.toContain('https://old.example');
  });

  it('Host Verification uses the auth provider Studio, not the cached one, when the read fails', async () => {
    const rejected = (link: string) =>
      ({
        ...studio,
        verification_status: 'rejected',
        verification_link: link,
      }) as unknown as StudioRow;
    client.setQueryData(studioKey(), {
      studio: rejected('https://old.example'),
    });
    auth = {
      ...auth,
      dbStudio: rejected('https://provider.example'),
    } as AuthFakeValue;
    mocks.fetchMyStudio.mockResolvedValue({ studio: null, error: 'boom' });
    await mount('/host/verify');
    expect(hostInputs()).toContain('https://provider.example');
    expect(hostInputs()).not.toContain('https://old.example');
  });

  it('Studio Profile keeps what the Host typed after a failed first read and a later good read', async () => {
    mocks.fetchMyStudio.mockResolvedValue({ studio: null, error: 'boom' });
    await mount('/host/studio');
    await type(NAME, 'Typed');
    mocks.fetchMyStudio.mockResolvedValue({
      studio: { ...studio, name: 'Server', bio: 'Server bio' },
      error: null,
    });
    await refresh();
    expect(value(NAME)).toBe('Typed');
    expect(value('#studio-profile-bio')).toBe('Server bio');
  });

  it('Host Verification keeps what the Host typed after a failed first read and a later good read', async () => {
    const unverified = {
      ...studio,
      verification_status: 'unverified',
      verification_link: null,
    } as unknown as StudioRow;
    auth = { ...auth, dbStudio: unverified } as AuthFakeValue;
    mocks.fetchMyStudio.mockResolvedValue({ studio: null, error: 'boom' });
    await mount('/host/verify');
    await type('input[type=url]', 'https://typed.example');
    mocks.fetchMyStudio.mockResolvedValue({
      studio: { ...unverified, verification_note: 'Server note' },
      error: null,
    });
    await refresh();
    expect(value('input[type=url]')).toBe('https://typed.example');
  });

  it('the new Listing form keeps what the Host typed after a failed first read and a later good read', async () => {
    mocks.fetchMyStudio.mockResolvedValue({ studio: null, error: 'boom' });
    auth = { ...auth, dbStudio: null } as AuthFakeValue;
    await mount('/host/new');
    await type('#wizard-workshop-title', 'Typed workshop');
    await type('#wizard-meeting-point', 'Typed studio address');
    mocks.fetchMyStudio.mockResolvedValue({
      studio: {
        ...studio,
        default_meeting_point: 'Server studio address',
      },
      error: null,
    });
    await refresh();
    expect(value('#wizard-workshop-title')).toBe('Typed workshop');
    expect(value('#wizard-meeting-point')).toBe('Typed studio address');
  });

  it('a Studio saved on Host Verification after a failed first read closes the form', async () => {
    const unverified = {
      ...studio,
      verification_status: 'unverified',
    } as unknown as StudioRow;
    auth = { ...auth, dbStudio: unverified } as AuthFakeValue;
    mocks.fetchMyStudio.mockResolvedValue({ studio: null, error: 'boom' });
    await mount('/host/verify');
    await type('input[type=url]', 'https://instagram.com/ari');
    mocks.submit.mockResolvedValue({
      studio: {
        ...unverified,
        verification_status: 'pending',
        verification_link: 'https://instagram.com/ari',
      },
      error: null,
    });
    mocks.fetchMyStudio.mockResolvedValue({ studio: null, error: 'boom' });
    await act(async () =>
      container
        .querySelector('form')!
        .dispatchEvent(
          new Event('submit', { bubbles: true, cancelable: true }),
        ),
    );
    await settle();
    expect(mocks.submit).toHaveBeenCalledTimes(1);
    expect(container.querySelector('form')).toBeNull();
  });
});

describe('Host Studio: reads cancelled by a save run again', () => {
  const inFlight = () => {
    const first = deferred<unknown>();
    mocks.fetchMyStudio.mockReturnValueOnce(first.promise);
    return first;
  };

  it('a Studio read cancelled by a save is read again', async () => {
    inFlight();
    const read = client.prefetchQuery({
      queryKey: studioKey(),
      queryFn: () => mocks.fetchMyStudio(),
    });
    // An observer keeps the query active, so it can be read again
    const { QueryObserver } = await import('@tanstack/react-query');
    const stop = new QueryObserver(client, {
      queryKey: studioKey(),
      queryFn: () => mocks.fetchMyStudio(),
    }).subscribe(() => {});
    mocks.fetchMyStudio.mockResolvedValue({
      studio: { ...studio, name: 'Newest' },
      error: null,
    });
    await storeSavedStudio(client, 'u1', { ...studio, name: 'Saved' });
    await settle();
    stop();
    void read;
    expect(mocks.fetchMyStudio.mock.calls.length).toBeGreaterThanOrEqual(2);
  });
});

describe('Host Studio: failed booking summaries on a revisit', () => {
  it('drop stale summary blockers instead of keeping old counts', async () => {
    const draftA: Listing = { ...listingA, status: 'paused' };
    mocks.fetchMyStudioListings.mockResolvedValue({
      studio,
      listings: [draftA],
      error: null,
    });
    mocks.fetchSummaries.mockResolvedValue({
      summariesByListingId: {
        l1: {
          listingId: 'l1',
          bookedSeats: 7,
          checkedInSeats: 0,
          pendingSlipsCount: 1,
          overdueSlipsCount: 0,
          refundPendingCount: 0,
          upcomingConfirmedCount: 0,
        },
      },
      error: null,
    });
    await mount('/host');

    const openDeleteDialog = async () => {
      const more = container.querySelector<HTMLButtonElement>(
        '[aria-label="More options"]',
      );
      await act(async () => more?.click());
      await settle();
      const del = container.querySelector<HTMLButtonElement>(
        '[aria-label="Delete Clay A"]',
      );
      await act(async () => del?.click());
      await settle();
    };

    await openDeleteDialog();
    expect(container.querySelector('[role="dialog"]')?.textContent).toContain(
      'You cannot delete this workshop yet',
    );
    const keep = [...container.querySelectorAll('button')].find((b) =>
      b.textContent?.includes('KEEP WORKSHOP'),
    );
    await act(async () => keep?.click());
    await settle();

    mocks.fetchSummaries.mockResolvedValue({
      summariesByListingId: {},
      error: 'down',
    });
    await refresh();
    await openDeleteDialog();
    expect(
      container.querySelector('[role="dialog"]')?.textContent,
    ).not.toContain('You cannot delete this workshop yet');
  });
});

describe('Host Studio: one form per User', () => {
  async function asUser(id: string | null) {
    auth = {
      ...auth,
      user: id ? { id } : null,
      dbStudio: id ? { ...studio, owner_id: id } : null,
    } as unknown as AuthFakeValue;
  }
  async function remount(path: string) {
    await act(async () => root.unmount());
    root = createRoot(container);
    // The same mounted tree with another auth value: render again without unmounting
    void path;
  }
  void remount;

  async function rerender(path: string) {
    await mount(path);
  }

  const cases: Array<[string, string, string]> = [
    ['Studio Profile', '/host/studio', '#studio-profile-name'],
    ['Host Verification', '/host/verify', 'input[type=url]'],
    ['new Listing form', '/host/new', '#wizard-workshop-title'],
    ['edit Listing form', '/host/a/edit', '#wizard-workshop-title'],
  ];
  for (const [name, path, selector] of cases) {
    it(`${name}: A types, signs out, B signs in on the mounted page, B sees nothing of A`, async () => {
      const unverified = {
        ...studio,
        verification_status: 'unverified',
        verification_link: null,
      } as unknown as StudioRow;
      mocks.fetchMyStudio.mockResolvedValue({
        studio: unverified,
        error: null,
      });
      await asUser('u1');
      await mount(path);
      await type(selector, 'TYPED BY A');
      await asUser(null);
      await rerender(path);
      await asUser('u2');
      mocks.fetchMyStudio.mockResolvedValue({
        studio: { ...unverified, owner_id: 'u2', name: 'B Studio' },
        error: null,
      });
      await rerender(path);
      expect(hostInputs()).not.toContain('TYPED BY A');
    });
  }
});

describe('Host Studio: new Listing form follows the Studio that was read', () => {
  const TITLE_INPUT = '#wizard-workshop-title';
  const ADDRESS_INPUT = '#wizard-meeting-point';

  const categoryButton = (name: string) =>
    [...container.querySelectorAll('button')].find(
      (b) => b.textContent?.trim() === name,
    );

  it('replaces an old Studio name, location and specialties after a rename on another device', async () => {
    savedProfile.current = {
      id: 'u1',
      name: 'Host',
      studioName: 'Ari Clay',
      hostBio: 'Clay',
      savedAreas: ['Ari'],
      defaultGoogleMapsUrl: 'https://maps.app.goo.gl/old',
      teachingCategories: ['Craft'],
      customCategoriesText: 'Old Specialty',
    };
    mocks.fetchMyStudio.mockResolvedValue({
      studio: {
        ...studio,
        name: 'Renamed Studio',
        bio: 'New bio',
        primary_neighborhood: 'Thonglor',
        default_meeting_point: 'Soi Thonglor 9',
        default_google_maps_url: 'https://maps.app.goo.gl/thonglor',
        teaching_categories: ['Food'],
        custom_categories: ['Matcha'],
      },
      error: null,
    });
    await mount('/host/new');
    expect(text()).toContain('Renamed Studio');
    expect(text()).toContain('Thonglor');
    expect(text()).toContain('Matcha');
    expect(text()).not.toContain('Ari Clay');
    expect(text()).not.toContain('https://maps.app.goo.gl/old');
    expect(text()).not.toContain('Old Specialty');
    expect(categoryButton('Food')?.getAttribute('aria-checked')).toBe('true');
    expect(categoryButton('Craft')?.getAttribute('aria-checked')).toBe('false');
  });

  it('keeps what the Host typed before the read finished', async () => {
    const read = deferred<unknown>();
    mocks.fetchMyStudio.mockReturnValue(read.promise);
    auth = { ...auth, dbStudio: null } as unknown as AuthFakeValue;
    await mount('/host/new');
    await type(TITLE_INPUT, 'Typed workshop');
    await type(ADDRESS_INPUT, 'Typed address');
    await act(async () => {
      read.resolve({
        studio: {
          ...studio,
          name: 'Renamed Studio',
          default_meeting_point: 'Studio address',
        },
        error: null,
      });
    });
    await act(async () => {
      await client.invalidateQueries();
    });
    await settle();
    expect(value(TITLE_INPUT)).toBe('Typed workshop');
    expect(value(ADDRESS_INPUT)).toBe('Typed address');
  });

  it('shows nothing of the saved profile of a signed-out User when the account of the next User load fails', async () => {
    savedProfile.current = {
      id: undefined,
      name: 'Host A',
      studioName: 'A Studio',
      hostBio: 'A bio',
      savedAreas: ['Thonglor'],
      defaultGoogleMapsUrl: 'https://maps.app.goo.gl/a-studio',
      teachingCategories: ['Craft'],
      customCategoriesText: 'A Specialty',
    };
    auth = { ...auth, dbStudio: null } as unknown as AuthFakeValue;
    mocks.fetchMyStudio.mockResolvedValue({ studio: null, error: 'down' });
    await mount('/host/new');
    expect(text()).not.toContain('A Studio');
    expect(text()).not.toContain('A bio');
    expect(text()).not.toContain('Thonglor');
    expect(text()).not.toContain('A Specialty');
    expect(value(ADDRESS_INPUT)).toBe('');
    expect(categoryButton('Craft')?.getAttribute('aria-checked')).toBe('false');
  });

  it('pre-fills Step 1.3 address from Studio and preserves values across TBD toggle', async () => {
    const studioWithAddress = {
      ...studio,
      default_meeting_point: 'Red building, Talat Noi, Bangkok',
      default_meeting_note: 'Enter through the green gate',
    } as unknown as StudioRow;
    auth = { ...auth, dbStudio: studioWithAddress } as AuthFakeValue;
    mocks.fetchMyStudio.mockResolvedValue({
      studio: studioWithAddress,
      error: null,
    });
    await mount('/host/new?step=meeting_point');

    const step = container.querySelector('[data-wizard-step="meeting_point"]')!;
    expect(value(ADDRESS_INPUT)).toBe('Red building, Talat Noi, Bangkok');
    expect(
      (container.querySelector('#wizard-meeting-note') as HTMLTextAreaElement)
        .value,
    ).toBe('Enter through the green gate');

    const checkbox =
      step.querySelector<HTMLButtonElement>('[role="checkbox"]')!;
    expect(checkbox.getAttribute('aria-checked')).toBe('false');
    await act(async () => checkbox.click());
    await settle();

    expect(checkbox.getAttribute('aria-checked')).toBe('true');
    expect(step.textContent).toContain('What guests will see');
    expect(step.textContent).toContain('Venue TBD (Bangkok)');
    expect(
      container.querySelector(ADDRESS_INPUT)!.closest('[hidden]'),
    ).not.toBeNull();

    await act(async () => checkbox.click());
    await settle();

    expect(checkbox.getAttribute('aria-checked')).toBe('false');
    expect(value(ADDRESS_INPUT)).toBe('Red building, Talat Noi, Bangkok');
    expect(
      (container.querySelector('#wizard-meeting-note') as HTMLTextAreaElement)
        .value,
    ).toBe('Enter through the green gate');
  });
});
