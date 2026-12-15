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

const mocks = vi.hoisted(() => ({
  fetchMyStudio: vi.fn(),
  fetchMyListingBySlug: vi.fn(),
  fetchMyStudioListings: vi.fn(),
  fetchSummaries: vi.fn(),
  toggle: vi.fn(),
  remove: vi.fn(),
  updateListing: vi.fn(),
  updateStudioProfile: vi.fn(),
  refreshPublicListings: vi.fn(),
  invalidateListingCache: vi.fn(),
  showToast: vi.fn(),
}));

vi.mock('../../src/services/analytics', () => ({ track: vi.fn() }));
vi.mock('../../src/services/studioService', () => ({
  fetchMyStudio: mocks.fetchMyStudio,
}));
vi.mock('../../src/services/hostListingsService', () => ({
  fetchMyListingBySlug: mocks.fetchMyListingBySlug,
  fetchMyStudioListings: mocks.fetchMyStudioListings,
  toggleListingStatus: mocks.toggle,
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
    profile: { name: 'Host', teachingCategories: [] },
    showToast: mocks.showToast,
    refreshPublicListings: mocks.refreshPublicListings,
    updateStudioProfile: mocks.updateStudioProfile,
  }),
}));
vi.mock('../../src/components/NavDrawer', () => ({ NavDrawer: () => null }));

import HostDashboardPage from '../../src/pages/host/HostDashboardPage';
import HostListingFormPage from '../../src/pages/host/HostListingFormPage';
import HostStudioProfilePage from '../../src/pages/host/HostStudioProfilePage';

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

const auth = {
  authLoading: false,
  forcedSignOutCount: 0,
  session: null,
  user: { id: 'u1' },
  dbProfile: null,
  dbStudio: studio,
  refreshProfileAndStudio: vi.fn(),
} as unknown as AuthFakeValue;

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
  mocks.refreshPublicListings.mockResolvedValue(undefined);
});

afterEach(() => {
  act(() => root.unmount());
  container.remove();
});

const TITLE = '#host-workshop-title';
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
    expect(text()).toContain('boom');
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

  it('shows Paused at once and still refreshes Discover', async () => {
    await mount('/host');
    const discover = deferred<void>();
    mocks.refreshPublicListings.mockReturnValue(discover.promise);
    mocks.toggle.mockResolvedValue({
      listing: { ...listingA, status: 'paused' },
      error: null,
    });
    await click('Pause Clay A');
    expect(
      container.querySelector('[aria-label="Publish Clay A"]'),
    ).not.toBeNull();
    expect(container.querySelector('[aria-label="Pause Clay A"]')).toBeNull();
    expect(mocks.refreshPublicListings).toHaveBeenCalledTimes(1);
    expect(mocks.invalidateListingCache).toHaveBeenCalledWith('a');
    expect(mocks.showToast).not.toHaveBeenCalled();
    await act(async () => discover.resolve());
    expect(mocks.showToast).toHaveBeenCalledWith('Workshop paused');
  });

  it('removes a deleted Listing and refreshes Discover', async () => {
    await mount('/host');
    mocks.remove.mockResolvedValue({ error: null });
    await click('Delete Clay A');
    await click('DELETE WORKSHOP');
    expect(text()).not.toContain('Clay A');
    expect(text()).toContain('Clay B');
    expect(mocks.invalidateListingCache).toHaveBeenCalledWith('a');
    expect(mocks.refreshPublicListings).toHaveBeenCalledTimes(1);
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
    expect(text()).toContain('listings down');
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
