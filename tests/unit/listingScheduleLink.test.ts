// @vitest-environment jsdom
import { createElement, act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { ListingPolicyAndHost } from '../../src/components/listing/ListingPolicyAndHost';
import {
  mapDbListingCardToListing,
  mapDbListingToListing,
} from '../../shared/services/listingCardMapper';
import { buildListingBySlugParams } from '../../src/services/listingQuery';
import type { Listing } from '../../shared/types';
import { makeWorkshop } from './fixtures';

(
  globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }
).IS_REACT_ACT_ENVIRONMENT = true;

let container: HTMLDivElement;
let root: Root;

beforeEach(() => {
  container = document.createElement('div');
  document.body.appendChild(container);
  root = createRoot(container);
});

afterEach(() => {
  act(() => root.unmount());
  container.remove();
});

function Schedule() {
  const { pathname, state } = useLocation();
  return createElement('p', null, `${pathname} ${JSON.stringify(state)}`);
}

async function render(listing: Listing) {
  await act(async () => {
    root.render(
      createElement(
        MemoryRouter,
        null,
        createElement(
          Routes,
          null,
          createElement(Route, {
            path: '/',
            element: createElement(ListingPolicyAndHost, {
              listing,
              origin: '/bookings',
            }),
          }),
          createElement(Route, {
            path: '/studios/:slug',
            element: createElement(Schedule),
          }),
        ),
      ),
    );
  });
}

describe('Listing page link to the Studio Schedule', () => {
  it('opens the schedule of the Studio with the Listing as its way back', async () => {
    await render(makeWorkshop({ slug: 'clay-ari', studioSlug: 'clay-house' }));
    const link = container.querySelector('a');
    expect(link?.textContent).toBe('See all sessions');
    expect(link?.getAttribute('href')).toBe('/studios/clay-house');

    await act(async () => link?.click());
    expect(container.textContent).toBe(
      '/studios/clay-house {"from":"/listings/clay-ari?from=%2Fbookings"}',
    );
  });

  it('is hidden when the Listing has no Studio slug', async () => {
    await render(makeWorkshop({ studioSlug: undefined }));
    expect(container.querySelector('a')).toBeNull();
  });

  it('gets the Studio slug from the public Listing read', () => {
    const select = buildListingBySlugParams('clay-ari').get('select');
    expect(select).toContain('studios!inner(id,slug,');

    const row = {
      id: 'l1',
      studio_id: 's1',
      slug: 'clay-ari',
      title: 'Clay',
      neighborhood: 'Ari',
      images: [],
      studio: { id: 's1', slug: 'clay-house', name: 'Clay House' },
    } as unknown as Parameters<typeof mapDbListingToListing>[0];
    expect(mapDbListingToListing(row).studioSlug).toBe('clay-house');
  });
});

describe('Verified Studio badge', () => {
  const row = (verification_status?: string) =>
    ({
      id: 'l1',
      studio_id: 's1',
      slug: 'clay-ari',
      title: 'Clay',
      neighborhood: 'Ari',
      price: 0,
      images: [],
      studio: { id: 's1', name: 'Clay House', verification_status },
    }) as unknown as Parameters<typeof mapDbListingToListing>[0];

  it.each([
    ['approved', true],
    ['unverified', false],
    ['pending', false],
    ['rejected', false],
    [undefined, false],
  ])('with status %s shows the badge: %s', async (status, shown) => {
    for (const map of [mapDbListingToListing, mapDbListingCardToListing]) {
      const listing = map(row(status));
      expect(listing.studioVerificationStatus).toBe(status);
      await render(listing);
      expect(container.textContent?.includes('Verified Studio')).toBe(shown);
    }
  });
});
