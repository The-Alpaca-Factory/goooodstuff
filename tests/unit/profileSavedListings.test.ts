// @vitest-environment jsdom
// My Profile says that Saved Listings load or failed, and not that there are none (#625).
import { createElement, act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { MemoryRouter, useLocation } from 'react-router-dom';
import { QueryClientProvider } from '@tanstack/react-query';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createQueryClient } from '../../src/lib/queryClient';
import { AppStoreProvider } from '../../src/store/AppStoreContext';
import { STORAGE_KEY } from '../../src/store/persistedState';
import { ToastProvider } from '../../src/store/ToastContext';
import { changeAppLanguage } from '../../src/i18n/i18n';
import ProfilePage from '../../src/pages/ProfilePage';
import ProfileSavedPage from '../../src/pages/ProfileSavedPage';
import { SavedActivityCard } from '../../src/components/profile/SavedActivityCard';
import {
  filterAndSortSavedListings,
  getSavedCategoryCounts,
} from '../../src/utils/savedListingsFilter';
import { AuthFake, type AuthFakeValue } from './fakes/authFake';
import { makeWorkshop } from './fixtures';

(
  globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }
).IS_REACT_ACT_ENVIRONMENT = true;

const mocks = vi.hoisted(() => ({ fetchBySlugs: vi.fn() }));

vi.mock('../../src/services/listingsService', async (orig) => ({
  ...(await orig<typeof import('../../src/services/listingsService')>()),
  fetchListingsBySlugs: mocks.fetchBySlugs,
}));

const visitor = {
  authLoading: false,
  forcedSignOutCount: 0,
  offlineUserId: null,
  user: null,
  dbProfile: null,
  dbStudio: null,
  profileStatus: 'ready',
} as unknown as AuthFakeValue;

const clay = makeWorkshop();
const loaded = { listings: [clay], error: null };

let container: HTMLDivElement;
let root: Root;

const flush = () =>
  act(async () => {
    for (let i = 0; i < 6; i += 1) await new Promise((r) => setTimeout(r, 0));
  });

async function mount(savedSlugs: string[]) {
  window.localStorage.setItem(STORAGE_KEY, JSON.stringify({ savedSlugs }));
  await act(async () =>
    root.render(
      createElement(
        MemoryRouter,
        null,
        createElement(
          AuthFake,
          { value: visitor },
          createElement(
            ToastProvider,
            null,
            createElement(
              QueryClientProvider,
              { client: createQueryClient() },
              createElement(AppStoreProvider, null, createElement(ProfilePage)),
            ),
          ),
        ),
      ),
    ),
  );
  await flush();
}

const section = () =>
  container.querySelector('section[aria-label="Saved Activities"]') ??
  container.querySelector('section[aria-label="กิจกรรมที่บันทึกไว้"]');
const text = () => section()?.textContent ?? '';
const savedCount = () =>
  [...container.querySelectorAll('p')].find((p) => p.textContent === 'Saved')
    ?.previousElementSibling?.textContent;
const EMPTY = 'No saved activities yet';

beforeEach(() => {
  window.localStorage.clear();
  mocks.fetchBySlugs.mockReset().mockResolvedValue(loaded);
  container = document.createElement('div');
  document.body.appendChild(container);
  root = createRoot(container);
});

afterEach(async () => {
  act(() => root.unmount());
  container.remove();
  await changeAppLanguage('en');
});

describe('Saved Listings on My Profile', () => {
  it('show a loading state, not the empty message, while they load', async () => {
    mocks.fetchBySlugs.mockReturnValue(new Promise(() => {}));
    await mount([clay.slug]);
    expect(section()?.querySelector('[role="status"]')).not.toBeNull();
    expect(text()).not.toContain(EMPTY);
    expect(savedCount()).toBe('–');
  });

  it.each([
    ['en', 'Could not load your saved activities.', 'Retry', EMPTY],
    ['th', 'โหลดกิจกรรมที่บันทึกไว้ไม่สำเร็จ', 'ลองอีกครั้ง', 'ยังไม่มีกิจกรรม'],
  ] as const)(
    'show an error with a retry after a failed load (%s)',
    async (language, message, retry, empty) => {
      await changeAppLanguage(language);
      mocks.fetchBySlugs.mockResolvedValueOnce({
        listings: [],
        error: 'down',
      });
      await mount([clay.slug]);
      expect(section()?.querySelector('[role="alert"]')?.textContent).toContain(
        message,
      );
      expect(text()).not.toContain(empty);
      const button = [...section()!.querySelectorAll('button')].find(
        (b) => b.textContent === retry,
      );
      await act(async () => button!.click());
      await flush();
      expect(text()).toContain(clay.title);
    },
  );

  it('show the empty message only when there are none', async () => {
    await mount([]);
    expect(text()).toContain(EMPTY);
    expect(savedCount()).toBe('0');
    expect(mocks.fetchBySlugs).not.toHaveBeenCalled();
  });

  it('show the loaded Listings', async () => {
    await mount([clay.slug]);
    expect(text()).toContain(clay.title);
    expect(text()).not.toContain(EMPTY);
    expect(savedCount()).toBe('1');
  });
});

describe('savedListingsFilter', () => {
  const craftLow = makeWorkshop({
    slug: 'craft-low',
    title: 'Craft Low',
    category: 'Craft',
    price: 800,
    rating: 4.5,
  });
  const foodMid = makeWorkshop({
    slug: 'food-mid',
    title: 'Food Mid',
    category: 'Food',
    price: 1500,
    rating: 4.9,
  });
  const craftHigh = makeWorkshop({
    slug: 'craft-high',
    title: 'Craft High',
    category: 'Craft',
    price: 2200,
    rating: 4.7,
  });
  const list = [craftLow, foodMid, craftHigh];

  it('counts only categories present in saved listings in canonical order', () => {
    expect(getSavedCategoryCounts(list)).toEqual([
      { category: 'Craft', count: 2 },
      { category: 'Food', count: 1 },
    ]);
    expect(getSavedCategoryCounts([])).toEqual([]);
  });

  it('filters by category and sorts by recent, price, and rating', () => {
    expect(
      filterAndSortSavedListings(list, 'all', 'recent').map((l) => l.slug),
    ).toEqual(['craft-low', 'food-mid', 'craft-high']);

    expect(
      filterAndSortSavedListings(list, 'Craft', 'recent').map((l) => l.slug),
    ).toEqual(['craft-low', 'craft-high']);

    expect(
      filterAndSortSavedListings(list, 'all', 'price-low').map((l) => l.slug),
    ).toEqual(['craft-low', 'food-mid', 'craft-high']);

    expect(
      filterAndSortSavedListings(list, 'all', 'price-high').map((l) => l.slug),
    ).toEqual(['craft-high', 'food-mid', 'craft-low']);

    expect(
      filterAndSortSavedListings(list, 'all', 'top-rated').map((l) => l.slug),
    ).toEqual(['food-mid', 'craft-high', 'craft-low']);
  });
});

describe('SavedActivityCard', () => {
  it('renders listing details, links with originPath state, and calls onRemove without navigating', async () => {
    let observedLocation: { pathname: string; state: unknown } | null = null;
    function LocationProbe() {
      const loc = useLocation();
      observedLocation = { pathname: loc.pathname, state: loc.state };
      return null;
    }

    const onRemove = vi.fn();
    await act(async () =>
      root.render(
        createElement(
          MemoryRouter,
          { initialEntries: ['/profile/saved'] },
          createElement(LocationProbe),
          createElement(SavedActivityCard, {
            listing: clay,
            originPath: '/profile/saved',
            onRemove,
          }),
        ),
      ),
    );
    await flush();

    expect(container.textContent).toContain(clay.title);
    expect(container.textContent).toContain('5.0');
    expect(container.textContent).toContain('Ari');

    const removeBtn = container.querySelector<HTMLButtonElement>(
      `button[aria-label="Remove ${clay.title} from saved"]`,
    );
    expect(removeBtn).not.toBeNull();

    await act(async () => removeBtn!.click());
    expect(onRemove).toHaveBeenCalledWith(clay.slug);
    expect(observedLocation).toEqual({
      pathname: '/profile/saved',
      state: null,
    });

    const link = container.querySelector<HTMLAnchorElement>('a');
    expect(link?.getAttribute('href')).toBe(`/listings/${clay.slug}`);
    await act(async () => link!.click());
    expect(observedLocation).toEqual({
      pathname: `/listings/${clay.slug}`,
      state: { from: '/profile/saved' },
    });
  });
});

describe('ProfileSavedPage', () => {
  const craftA = makeWorkshop({
    slug: 'craft-a',
    title: 'Ceramic Mug',
    category: 'Craft',
    price: 1450,
    rating: 4.9,
  });
  const foodB = makeWorkshop({
    slug: 'food-b',
    title: 'Sourdough Bake',
    category: 'Food',
    price: 950,
    rating: 4.7,
  });

  async function mountSavedPage(savedSlugs: string[]) {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify({ savedSlugs }));
    await act(async () =>
      root.render(
        createElement(
          MemoryRouter,
          { initialEntries: ['/profile/saved'] },
          createElement(
            AuthFake,
            { value: visitor },
            createElement(
              ToastProvider,
              null,
              createElement(
                QueryClientProvider,
                { client: createQueryClient() },
                createElement(
                  AppStoreProvider,
                  null,
                  createElement(ProfileSavedPage),
                ),
              ),
            ),
          ),
        ),
      ),
    );
    await flush();
  }

  it('shows loading, error with retry, and empty states', async () => {
    mocks.fetchBySlugs.mockReturnValueOnce(new Promise(() => {}));
    await mountSavedPage([craftA.slug]);
    expect(container.querySelector('[role="status"]')).not.toBeNull();
    expect(container.textContent).not.toContain(EMPTY);

    act(() => root.unmount());
    root = createRoot(container);

    mocks.fetchBySlugs.mockResolvedValueOnce({ listings: [], error: 'down' });
    await mountSavedPage([craftA.slug]);
    expect(container.querySelector('[role="alert"]')?.textContent).toContain(
      'Could not load your saved activities.',
    );

    act(() => root.unmount());
    root = createRoot(container);

    await mountSavedPage([]);
    expect(container.textContent).toContain(EMPTY);
    const exploreLink =
      container.querySelector<HTMLAnchorElement>('a[href="/"]');
    expect(exploreLink).not.toBeNull();
  });

  it('filters by category, sorts listings, and removes an item cleanly', async () => {
    mocks.fetchBySlugs.mockResolvedValue({
      listings: [craftA, foodB],
      error: null,
    });
    await mountSavedPage([craftA.slug, foodB.slug]);

    const backLink =
      container.querySelector<HTMLAnchorElement>('a[href="/profile"]');
    expect(backLink).not.toBeNull();

    const cards = () =>
      [...container.querySelectorAll('main a[href^="/listings/"]')].map((el) =>
        el.getAttribute('href'),
      );
    expect(cards()).toEqual(['/listings/craft-a', '/listings/food-b']);

    // Sort by price low to high
    const select = container.querySelector<HTMLSelectElement>('select');
    expect(select).not.toBeNull();
    await act(async () => {
      select!.value = 'price-low';
      select!.dispatchEvent(new Event('change', { bubbles: true }));
    });
    expect(cards()).toEqual(['/listings/food-b', '/listings/craft-a']);

    // Filter to Food
    const filterButtons = [
      ...container.querySelectorAll<HTMLButtonElement>('[role="group"] button'),
    ];
    expect(filterButtons).toHaveLength(3);
    await act(async () => filterButtons[2]!.click());
    expect(cards()).toEqual(['/listings/food-b']);

    // Unsave the only Food item — falls back to All and shows Craft item
    const removeFood = container.querySelector<HTMLButtonElement>(
      `button[aria-label="Remove ${foodB.title} from saved"]`,
    );
    await act(async () => removeFood!.click());
    await flush();
    expect(cards()).toEqual(['/listings/craft-a']);
  });
});
