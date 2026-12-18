// @vitest-environment jsdom
import { createElement, act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { makeWorkshop } from './fixtures';

const fetchPublished = vi.fn();
const fetchBySlugs = vi.fn();
const takeEarly = vi.fn();
const readInjected = vi.fn();

vi.mock('../../src/services/listingsService', () => ({
  fetchPublishedListings: () => fetchPublished(),
  fetchListingsBySlugs: (slugs: string[]) => fetchBySlugs(slugs),
}));
vi.mock('../../src/services/prefetchedListings', () => ({
  readInjectedListings: () => readInjected(),
  takeEarlyListings: () => takeEarly(),
}));

import { usePublicListings } from '../../src/store/usePublicListings';

(
  globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }
).IS_REACT_ACT_ENVIRONMENT = true;

const a = makeWorkshop({ slug: 'a', remainingSeats: 5 });
const c = makeWorkshop({ slug: 'c' });

let root: Root;
let hook: ReturnType<typeof usePublicListings>;

function Probe({ savedSlugs }: { savedSlugs: string[] }) {
  hook = usePublicListings(savedSlugs);
  return null;
}

function mount(savedSlugs: string[] = []) {
  act(() => root.render(createElement(Probe, { savedSlugs })));
}

beforeEach(() => {
  root = createRoot(document.createElement('div'));
  readInjected.mockReset().mockReturnValue(null);
  takeEarly.mockReset().mockResolvedValue(null);
  fetchPublished.mockReset().mockResolvedValue({ listings: [a], error: null });
  fetchBySlugs.mockReset().mockResolvedValue({ listings: [c], error: null });
});

afterEach(() => {
  act(() => root.unmount());
});

describe('usePublicListings', () => {
  it('starts empty, not loaded and without a request', () => {
    mount();
    expect(hook.allListings).toEqual([]);
    expect(hook.listingsLoaded).toBe(false);
    expect(hook.listingsLoading).toBe(false);
    expect(fetchPublished).not.toHaveBeenCalled();
  });

  it('starts loaded from the injected listings and skips the request', () => {
    readInjected.mockReturnValue([a]);
    mount();
    expect(hook.allListings).toEqual([a]);
    expect(hook.listingsLoaded).toBe(true);
    act(() => hook.ensurePublicListings());
    expect(fetchPublished).not.toHaveBeenCalled();
  });

  it('ensurePublicListings requests once', async () => {
    mount();
    await act(async () => hook.ensurePublicListings());
    await act(async () => hook.ensurePublicListings());
    expect(fetchPublished).toHaveBeenCalledTimes(1);
    expect(hook.allListings).toEqual([a]);
    expect(hook.listingsLoaded).toBe(true);
  });

  it('prefers the early prefetch', async () => {
    takeEarly.mockResolvedValue([c]);
    mount();
    await act(async () => hook.refreshPublicListings());
    expect(hook.allListings).toEqual([c]);
    expect(fetchPublished).not.toHaveBeenCalled();
  });

  it('keeps the list and reports the error when the request fails', async () => {
    mount();
    await act(async () => hook.refreshPublicListings());
    fetchPublished.mockResolvedValue({ listings: [], error: 'boom' });
    await act(async () => hook.refreshPublicListings());
    expect(hook.allListings).toEqual([a]);
    expect(hook.listingsError).toBe('boom');
    expect(hook.listingsLoaded).toBe(true);
  });

  it('getListing falls back to saved extras fetched by slug', async () => {
    mount(['a', 'c']);
    await act(async () => hook.refreshPublicListings());
    await act(async () => hook.ensureSavedListings());
    expect(fetchBySlugs).toHaveBeenCalledWith(['c']);
    expect(hook.getListing('c')).toEqual(c);
    expect(hook.getListing(undefined)).toBeUndefined();
    expect(hook.allListings).toEqual([a]);
  });

  it('does not fetch saved listings before ensureSavedListings', async () => {
    mount(['c']);
    await act(async () => hook.refreshPublicListings());
    expect(fetchBySlugs).not.toHaveBeenCalled();
  });

  describe('refreshLoadedListings', () => {
    const fewer = makeWorkshop({ slug: 'a', remainingSeats: 1 });

    it('does nothing until the list was requested', async () => {
      mount();
      await act(async () => hook.refreshLoadedListings());
      expect(fetchPublished).not.toHaveBeenCalled();
      expect(hook.listingsLoaded).toBe(false);
    });

    it('swaps in new data without a loading state', async () => {
      mount();
      await act(async () => hook.ensurePublicListings());
      fetchPublished.mockResolvedValue({ listings: [fewer], error: null });
      await act(async () => hook.refreshLoadedListings());
      expect(fetchPublished).toHaveBeenCalledTimes(2);
      expect(hook.allListings).toEqual([fewer]);
      expect(hook.listingsLoading).toBe(false);
    });

    it('reads a Saved Listing outside the first page again, even before Discover loaded', async () => {
      mount(['c']);
      await act(async () => hook.ensureSavedListings());
      expect(fetchBySlugs).toHaveBeenCalledTimes(1);
      expect(hook.getListing('c')).toEqual(c);
      const fewerC = makeWorkshop({ slug: 'c', remainingSeats: 1 });
      fetchBySlugs.mockResolvedValue({ listings: [fewerC], error: null });
      await act(async () => hook.refreshLoadedListings());
      expect(fetchBySlugs).toHaveBeenLastCalledWith(['c']);
      expect(hook.getListing('c')).toEqual(fewerC);
    });

    it('keeps a Saved Listing when its read fails', async () => {
      mount(['c']);
      await act(async () => hook.ensureSavedListings());
      fetchBySlugs.mockResolvedValue({ listings: [], error: 'boom' });
      await act(async () => hook.refreshLoadedListings());
      expect(hook.getListing('c')).toEqual(c);
      fetchBySlugs.mockRejectedValue(new Error('offline'));
      await act(async () => hook.refreshLoadedListings());
      expect(hook.getListing('c')).toEqual(c);
    });

    it('stays silent and keeps the old list when the request fails', async () => {
      mount();
      await act(async () => hook.ensurePublicListings());
      fetchPublished.mockResolvedValue({ listings: [], error: 'boom' });
      await act(async () => hook.refreshLoadedListings());
      expect(hook.allListings).toEqual([a]);
      expect(hook.listingsError).toBeNull();
      fetchPublished.mockRejectedValue(new Error('offline'));
      await act(async () => hook.refreshLoadedListings());
      expect(hook.allListings).toEqual([a]);
      expect(hook.listingsError).toBeNull();
    });

    describe('responses that arrive out of order', () => {
      const newest = makeWorkshop({ slug: 'a', remainingSeats: 2 });
      type Result = { listings: (typeof newest)[]; error: string | null };

      function deferred() {
        let resolve!: (value: Result) => void;
        const promise = new Promise<Result>((r) => (resolve = r));
        return { promise, resolve };
      }

      it('drops a slow first load that resolves after a refresh', async () => {
        const first = deferred();
        fetchPublished.mockReturnValueOnce(first.promise);
        mount();
        let load!: Promise<void>;
        await act(async () => {
          load = hook.refreshPublicListings();
        });
        fetchPublished.mockResolvedValue({ listings: [fewer], error: null });
        await act(async () => hook.refreshLoadedListings());
        expect(hook.allListings).toEqual([fewer]);

        await act(async () => {
          first.resolve({ listings: [a], error: null });
          await load;
        });
        expect(hook.allListings).toEqual([fewer]);
        expect(hook.listingsLoading).toBe(false);
        expect(hook.listingsLoaded).toBe(true);
      });

      it('drops a slow early request that resolves after a refresh', async () => {
        let release!: (value: (typeof a)[] | null) => void;
        takeEarly.mockReturnValueOnce(
          new Promise((r) => (release = r as typeof release)),
        );
        mount();
        let load!: Promise<void>;
        await act(async () => {
          load = hook.refreshPublicListings();
        });
        fetchPublished.mockResolvedValue({ listings: [fewer], error: null });
        await act(async () => hook.refreshLoadedListings());

        await act(async () => {
          release([a]);
          await load;
        });
        expect(hook.allListings).toEqual([fewer]);
        expect(hook.listingsLoaded).toBe(true);
      });

      it('keeps the newest of two refreshes that resolve in reverse order', async () => {
        mount();
        await act(async () => hook.ensurePublicListings());
        const older = deferred();
        const newer = deferred();
        fetchPublished
          .mockReturnValueOnce(older.promise)
          .mockReturnValueOnce(newer.promise);
        let one!: Promise<void>;
        let two!: Promise<void>;
        await act(async () => {
          one = hook.refreshLoadedListings();
          two = hook.refreshLoadedListings();
        });
        await act(async () => {
          newer.resolve({ listings: [newest], error: null });
          await two;
        });
        await act(async () => {
          older.resolve({ listings: [fewer], error: null });
          await one;
        });
        expect(hook.allListings).toEqual([newest]);
      });

      it('shows the older success when the newer request fails', async () => {
        mount();
        await act(async () => hook.ensurePublicListings());
        const older = deferred();
        const newer = deferred();
        fetchPublished
          .mockReturnValueOnce(older.promise)
          .mockReturnValueOnce(newer.promise);
        let one!: Promise<void>;
        let two!: Promise<void>;
        await act(async () => {
          one = hook.refreshLoadedListings();
          two = hook.refreshLoadedListings();
        });
        await act(async () => {
          newer.resolve({ listings: [], error: 'boom' });
          await two;
        });
        await act(async () => {
          older.resolve({ listings: [fewer], error: null });
          await one;
        });
        expect(hook.allListings).toEqual([fewer]);
        expect(hook.listingsError).toBeNull();
      });
    });

    it('clears an earlier load error when a background refresh succeeds', async () => {
      fetchPublished.mockResolvedValue({ listings: [], error: 'down' });
      mount();
      await act(async () => hook.ensurePublicListings());
      expect(hook.listingsError).toBe('down');

      fetchPublished.mockResolvedValue({ listings: [fewer], error: null });
      await act(async () => hook.refreshLoadedListings());
      expect(hook.listingsError).toBeNull();
      expect(hook.allListings).toEqual([fewer]);
    });
  });
});
