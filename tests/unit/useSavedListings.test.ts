// @vitest-environment jsdom
import { createElement, act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { QueryClientProvider } from '@tanstack/react-query';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { makeWorkshop } from './fixtures';

const m = vi.hoisted(() => ({
  fetchPublished: vi.fn(),
  fetchBySlugs: vi.fn(),
}));
vi.mock('../../src/services/listingsService', () => ({
  fetchPublishedListings: () => m.fetchPublished(),
  fetchListingsBySlugs: (slugs: string[]) => m.fetchBySlugs(slugs),
}));
vi.mock('../../src/services/prefetchedListings', () => ({
  readInjectedListings: () => null,
  takeEarlyListings: () => null,
}));

import { queryClient } from '../../src/lib/queryClient';
import { invalidateListingCache } from '../../src/lib/listingInvalidation';
import { discoverListingsQueryOptions } from '../../src/services/listingCardQueries';
import { useSavedListings } from '../../src/hooks/useSavedListings';

(
  globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }
).IS_REACT_ACT_ENVIRONMENT = true;

const card = (slug: string, title = slug) => makeWorkshop({ slug, title });
const failed = { listings: [], error: 'boom' };

let root: Root;
let titles: string[];

function Probe({ slugs }: { slugs: string[] }) {
  titles = useSavedListings(slugs).listings.map((l) => l.title);
  return null;
}

const settle = () =>
  act(async () => {
    for (let i = 0; i < 4; i += 1) await new Promise((r) => setTimeout(r, 0));
  });

async function show(...slugs: string[]) {
  act(() =>
    root.render(
      createElement(
        QueryClientProvider,
        { client: queryClient },
        createElement(Probe, { slugs }),
      ),
    ),
  );
  await settle();
}

async function close() {
  act(() => root.unmount());
  root = createRoot(document.createElement('div'));
}

const loadDiscover = () =>
  queryClient.fetchQuery(discoverListingsQueryOptions());

beforeEach(() => {
  queryClient.clear();
  root = createRoot(document.createElement('div'));
  titles = [];
  m.fetchPublished
    .mockReset()
    .mockResolvedValue({ listings: [card('a'), card('b')], error: null });
  m.fetchBySlugs.mockReset().mockImplementation(async (slugs: string[]) => ({
    listings: slugs.map((s) => card(s)),
    error: null,
  }));
});

afterEach(() => act(() => root.unmount()));

describe('useSavedListings', () => {
  it('requests only the slugs missing from the Discover list and keeps the saved order', async () => {
    await loadDiscover();
    await show('c', 'a');
    expect(m.fetchBySlugs.mock.calls).toEqual([[['c']]]);
    expect(titles).toEqual(['c', 'a']);
  });

  it('requests nothing when Discover has them all, or nothing is saved', async () => {
    await loadDiscover();
    await show('b', 'a');
    expect(titles).toEqual(['b', 'a']);
    await show();
    expect(titles).toEqual([]);
    expect(m.fetchBySlugs).not.toHaveBeenCalled();
  });

  it('requests every slug, and not the Discover list, when Discover never loaded', async () => {
    await show('a', 'c');
    expect(m.fetchBySlugs.mock.calls).toEqual([[['a', 'c']]]);
    expect(m.fetchPublished).not.toHaveBeenCalled();
  });

  it('waits for a first Discover load that is still running', async () => {
    let resolve!: (value: unknown) => void;
    m.fetchPublished.mockReturnValueOnce(new Promise((r) => (resolve = r)));
    void loadDiscover();
    await show('a', 'c');
    expect(m.fetchBySlugs).not.toHaveBeenCalled();
    resolve({ listings: [card('a')], error: null });
    await settle();
    expect(m.fetchBySlugs.mock.calls).toEqual([[['c']]]);
    expect(titles).toEqual(['a', 'c']);
  });

  it('sends no request on a second visit or when one is removed', async () => {
    await show('c', 'd', 'e');
    await show('c', 'e');
    expect(titles).toEqual(['c', 'e']);
    await close();
    await show('c', 'e');
    await show('e');
    expect(titles).toEqual(['e']);
    expect(m.fetchBySlugs).toHaveBeenCalledTimes(1);
  });

  it('keeps the others on screen while a newly saved one loads', async () => {
    await show('c');
    let resolve!: (value: unknown) => void;
    m.fetchBySlugs.mockReturnValueOnce(new Promise((r) => (resolve = r)));
    await show('c', 'd');
    expect(titles).toEqual(['c']);
    resolve({ listings: [card('c'), card('d')], error: null });
    await settle();
    expect(titles).toEqual(['c', 'd']);
  });

  it.each([
    ['returned an error', () => Promise.resolve(failed)],
    ['threw', () => Promise.reject(new Error('net'))],
  ])(
    'tries again on the next visit after a request that %s',
    async (_name, answer) => {
      m.fetchBySlugs.mockImplementationOnce(answer);
      await show('c');
      expect(titles).toEqual([]);
      await close();
      await show('c');
      expect(m.fetchBySlugs).toHaveBeenCalledTimes(2);
      expect(titles).toEqual(['c']);
    },
  );

  it('reads again after a change to a Listing and keeps the cards when that fails', async () => {
    await show('c');
    m.fetchBySlugs.mockResolvedValueOnce(failed);
    act(() => invalidateListingCache('c'));
    await settle();
    expect(titles).toEqual(['c']);
    m.fetchBySlugs.mockResolvedValue({
      listings: [card('c', 'c new')],
      error: null,
    });
    act(() => invalidateListingCache('c'));
    await settle();
    expect(titles).toEqual(['c new']);
  });

  it('keeps the loaded cards when the read for a newly saved one fails', async () => {
    await show('c');
    await close();
    m.fetchBySlugs.mockResolvedValueOnce(failed);
    await show('c', 'd');
    expect(m.fetchBySlugs).toHaveBeenLastCalledWith(['c', 'd']);
    expect(titles).toEqual(['c']);
  });

  it('keeps the loaded cards when the read after a Seat change fails', async () => {
    await loadDiscover();
    await show('a', 'c');
    await close();
    act(() => invalidateListingCache('a'));
    m.fetchBySlugs.mockResolvedValueOnce(failed);
    await show('a', 'c');
    expect(m.fetchBySlugs).toHaveBeenLastCalledWith(['a', 'c']);
    expect(titles).toEqual(['a', 'c']);
  });

  it('reads by slug at once when the Discover list becomes outdated while open', async () => {
    const consoleError = vi.spyOn(console, 'error');
    await loadDiscover();
    await show('a');
    expect(m.fetchBySlugs).not.toHaveBeenCalled();
    m.fetchBySlugs.mockResolvedValue({
      listings: [card('a', 'a new')],
      error: null,
    });
    act(() => void queryClient.invalidateQueries());
    await settle();
    expect(m.fetchBySlugs.mock.calls).toEqual([[['a']]]);
    expect(consoleError).not.toHaveBeenCalled();
    consoleError.mockRestore();
    expect(titles).toEqual(['a new']);
    expect(m.fetchPublished).toHaveBeenCalledTimes(1);
  });

  it('does not show an outdated Discover card as current', async () => {
    await loadDiscover();
    act(() => invalidateListingCache('a'));
    let resolve!: (value: unknown) => void;
    m.fetchBySlugs.mockReturnValueOnce(new Promise((r) => (resolve = r)));
    await show('a', 'b');
    expect(titles).toEqual(['a', 'b']);
    // The read did not return b: it is no longer published
    resolve({ listings: [card('a', 'a new')], error: null });
    await settle();
    expect(titles).toEqual(['a new']);
    expect(m.fetchPublished).toHaveBeenCalledTimes(1);
  });

  it('does not reuse an outdated earlier read when one is removed', async () => {
    await show('c', 'd');
    await close();
    act(() => invalidateListingCache('c'));
    await show('c');
    expect(m.fetchBySlugs).toHaveBeenLastCalledWith(['c']);
    expect(m.fetchBySlugs).toHaveBeenCalledTimes(2);
  });
});
