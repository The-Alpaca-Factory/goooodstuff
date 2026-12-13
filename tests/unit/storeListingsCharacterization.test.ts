// @vitest-environment jsdom
import { createElement, act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Listing } from '../../src/types';
import { makeWorkshop } from './fixtures';

const fetchPublished = vi.fn();
const fetchBySlugs = vi.fn();
const takeEarly = vi.fn();
const readInjected = vi.fn();

vi.mock('../../src/services/listingsService', () => ({
  fetchPublishedListings: (...a: unknown[]) => fetchPublished(...a),
  fetchListingsBySlugs: (...a: unknown[]) => fetchBySlugs(...a),
}));
vi.mock('../../src/services/prefetchedListings', () => ({
  readInjectedListings: () => readInjected(),
  takeEarlyListings: () => takeEarly(),
}));

import { AppStoreProvider } from '../../src/store/AppStoreContext';
import {
  useAppStore,
  type AppStoreContextValue,
} from '../../src/store/appStore';
import { AuthFake } from './fakes/authFake';
import type { AuthFakeValue } from './fakes/authFake';
import { ToastProvider } from '../../src/store/ToastContext';

(
  globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }
).IS_REACT_ACT_ENVIRONMENT = true;

const auth = {
  authLoading: false,
  session: null,
  user: null,
  dbProfile: null,
  dbStudio: null,
} as unknown as AuthFakeValue;

const a = makeWorkshop({ slug: 'a' });
const b = makeWorkshop({ slug: 'b' });
const c = makeWorkshop({ slug: 'c' });

let root: Root;
let store: AppStoreContextValue;
let renders: number;

function Reader() {
  store = useAppStore();
  renders += 1;
  return null;
}

function mount() {
  root = createRoot(document.createElement('div'));
  act(() => {
    root.render(
      createElement(
        AuthFake,
        { value: auth },
        createElement(
          ToastProvider,
          null,
          createElement(AppStoreProvider, null, createElement(Reader)),
        ),
      ),
    );
  });
}

const ok = (listings: Listing[]) => ({ listings, error: null });

beforeEach(() => {
  window.localStorage.clear();
  renders = 0;
  fetchPublished.mockReset();
  fetchBySlugs.mockReset();
  takeEarly.mockReset();
  readInjected.mockReset();
  readInjected.mockReturnValue(null);
  takeEarly.mockResolvedValue(null);
  fetchPublished.mockResolvedValue(ok([a, b]));
  fetchBySlugs.mockResolvedValue(ok([]));
});

afterEach(() => {
  act(() => root.unmount());
});

describe('public listings in AppStoreProvider', () => {
  it('starts empty and makes no request until asked', () => {
    mount();
    expect(store.allListings).toEqual([]);
    expect(store.listingsLoading).toBe(false);
    expect(store.listingsLoaded).toBe(false);
    expect(store.listingsError).toBeNull();
    expect(fetchPublished).not.toHaveBeenCalled();
  });

  it('starts loaded from the HTML-injected listings and does not fetch', () => {
    readInjected.mockReturnValue([c]);
    mount();
    expect(store.allListings).toEqual([c]);
    expect(store.listingsLoaded).toBe(true);
    act(() => store.ensurePublicListings());
    expect(fetchPublished).not.toHaveBeenCalled();
    expect(takeEarly).not.toHaveBeenCalled();
  });

  it('ensurePublicListings loads once and shows loading then loaded', async () => {
    let resolve!: (v: ReturnType<typeof ok>) => void;
    fetchPublished.mockReturnValue(new Promise((r) => (resolve = r)));
    mount();
    act(() => store.ensurePublicListings());
    expect(store.listingsLoading).toBe(true);
    act(() => store.ensurePublicListings());
    await act(async () => resolve(ok([a, b])));
    expect(store.listingsLoading).toBe(false);
    expect(store.listingsLoaded).toBe(true);
    expect(store.allListings).toEqual([a, b]);
    expect(fetchPublished).toHaveBeenCalledTimes(1);
  });

  it('uses the early prefetch instead of fetching', async () => {
    takeEarly.mockResolvedValue([c]);
    mount();
    await act(async () => store.ensurePublicListings());
    expect(store.allListings).toEqual([c]);
    expect(store.listingsLoaded).toBe(true);
    expect(fetchPublished).not.toHaveBeenCalled();
  });

  it('keeps the old list and sets the error when the fetch fails, and still marks loaded', async () => {
    mount();
    await act(async () => store.refreshPublicListings());
    expect(store.allListings).toEqual([a, b]);
    fetchPublished.mockResolvedValue({ listings: [], error: 'boom' });
    await act(async () => store.refreshPublicListings());
    expect(store.allListings).toEqual([a, b]);
    expect(store.listingsError).toBe('boom');
    expect(store.listingsLoaded).toBe(true);
    expect(store.listingsLoading).toBe(false);
  });

  it('clears the error on the next refresh', async () => {
    fetchPublished.mockResolvedValueOnce({ listings: [], error: 'boom' });
    mount();
    await act(async () => store.refreshPublicListings());
    expect(store.listingsError).toBe('boom');
    await act(async () => store.refreshPublicListings());
    expect(store.listingsError).toBeNull();
    expect(store.allListings).toEqual([a, b]);
  });

  it('refresh after the injected listings fetches again', async () => {
    readInjected.mockReturnValue([c]);
    mount();
    await act(async () => store.refreshPublicListings());
    expect(store.allListings).toEqual([a, b]);
  });

  it('getListing finds public listings, then saved extras, and handles no slug', async () => {
    window.localStorage.setItem(
      'goooodstuff_poc_v1',
      JSON.stringify({ savedSlugs: ['a', 'c'] }),
    );
    fetchBySlugs.mockResolvedValue(ok([c]));
    mount();
    await act(async () => store.refreshPublicListings());
    expect(store.getListing('a')).toEqual(a);
    expect(store.getListing('c')).toBeUndefined();
    expect(store.getListing(undefined)).toBeUndefined();
    await act(async () => store.ensureSavedListings());
    expect(store.getListing('c')).toEqual(c);
    expect(store.allListings).toEqual([a, b]);
  });
});

// Separate acts so React commits the loading state between the two renders
async function refreshInTwoSteps() {
  let resolve!: (v: ReturnType<typeof ok>) => void;
  fetchPublished.mockReturnValueOnce(new Promise((r) => (resolve = r)));
  act(() => {
    void store.refreshPublicListings();
  });
  await act(async () => resolve(ok([a])));
}

describe('saved listings fetch by slug', () => {
  function saveSlugs(slugs: string[]) {
    window.localStorage.setItem(
      'goooodstuff_poc_v1',
      JSON.stringify({ savedSlugs: slugs }),
    );
  }

  it('does nothing until ensureSavedListings is called', async () => {
    saveSlugs(['c']);
    mount();
    await act(async () => store.refreshPublicListings());
    expect(fetchBySlugs).not.toHaveBeenCalled();
  });

  it('fetches only saved slugs missing from the public list', async () => {
    saveSlugs(['a', 'c']);
    fetchBySlugs.mockResolvedValue(ok([c]));
    mount();
    await act(async () => store.refreshPublicListings());
    await act(async () => store.ensureSavedListings());
    expect(fetchBySlugs).toHaveBeenCalledTimes(1);
    expect(fetchBySlugs).toHaveBeenCalledWith(['c']);
  });

  it('waits while public listings are loading', async () => {
    saveSlugs(['c']);
    let resolve!: (v: ReturnType<typeof ok>) => void;
    fetchPublished.mockReturnValue(new Promise((r) => (resolve = r)));
    mount();
    act(() => {
      void store.refreshPublicListings();
    });
    await act(async () => store.ensureSavedListings());
    expect(fetchBySlugs).not.toHaveBeenCalled();
    await act(async () => resolve(ok([a])));
    expect(fetchBySlugs).toHaveBeenCalledWith(['c']);
  });

  it('does not ask twice for the same slug', async () => {
    saveSlugs(['c']);
    fetchBySlugs.mockResolvedValue(ok([c]));
    mount();
    await act(async () => store.refreshPublicListings());
    await act(async () => store.ensureSavedListings());
    await act(async () => store.refreshPublicListings());
    expect(fetchBySlugs).toHaveBeenCalledTimes(1);
  });

  it('asks again for a slug after the request returned an error', async () => {
    saveSlugs(['c']);
    fetchBySlugs.mockResolvedValueOnce({ listings: [], error: 'x' });
    mount();
    await refreshInTwoSteps();
    await act(async () => store.ensureSavedListings());
    expect(fetchBySlugs).toHaveBeenCalledTimes(1);
    await act(async () => store.refreshPublicListings());
    expect(fetchBySlugs).toHaveBeenCalledTimes(2);
  });

  it('asks again for a slug after the request threw', async () => {
    saveSlugs(['c']);
    fetchBySlugs.mockRejectedValueOnce(new Error('net'));
    mount();
    await refreshInTwoSteps();
    await act(async () => store.ensureSavedListings());
    await act(async () => store.refreshPublicListings());
    expect(fetchBySlugs).toHaveBeenCalledTimes(2);
  });

  it('fetches a newly saved slug', async () => {
    saveSlugs(['a']);
    mount();
    await act(async () => store.refreshPublicListings());
    await act(async () => store.ensureSavedListings());
    expect(fetchBySlugs).not.toHaveBeenCalled();
    fetchBySlugs.mockResolvedValue(ok([c]));
    await act(async () => store.toggleSave('c'));
    expect(fetchBySlugs).toHaveBeenCalledWith(['c']);
    expect(store.getListing('c')).toEqual(c);
  });
});
