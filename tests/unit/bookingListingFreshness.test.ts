// @vitest-environment jsdom
import { createElement, act } from 'react';
import { createRoot } from 'react-dom/client';
import { readFileSync } from 'node:fs';
import { describe, expect, it, vi } from 'vitest';

(
  globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }
).IS_REACT_ACT_ENVIRONMENT = true;

const uncached = vi.fn(() => Promise.resolve({ listing: null, error: null }));
const cached = vi.fn(() => Promise.resolve({ listing: null, error: null }));

vi.mock('../../src/services/listingsService', () => ({
  fetchPublishedListingBySlug: uncached,
}));
vi.mock('../../src/services/listingPrefetch', () => ({
  fetchListingCached: cached,
}));

describe('booking pages read fresh seats', () => {
  it('useLiveListing bypasses the detail page cache', async () => {
    const { useLiveListing } =
      await import('../../src/components/booking/useLiveListing');
    function Probe() {
      useLiveListing('pottery', undefined, true);
      return null;
    }
    const root = createRoot(document.createElement('div'));
    await act(async () => {
      root.render(createElement(Probe));
    });
    expect(uncached).toHaveBeenCalledWith('pottery');
    expect(cached).not.toHaveBeenCalled();
    act(() => root.unmount());
  });

  it.each(['BookingReviewPage', 'BookingPayPage'])(
    '%s invalidates the cache after a booking submit',
    (page) => {
      const source = readFileSync(`src/pages/${page}.tsx`, 'utf8');
      const submit = /await bookingActions\.create(?:Free|Paid)\(/.exec(source);
      const invalidate = source.indexOf('invalidateListingCache(slug)');
      const outcome = source.search(
        /if \((?:result\.error \|\| !result\.booking|error \|\| !booking)\)/,
      );
      expect(submit).not.toBeNull();
      expect(invalidate).toBeGreaterThan(submit!.index);
      expect(invalidate).toBeLessThan(outcome);
    },
  );
});
