// @vitest-environment jsdom
import { StrictMode, Suspense, act, createElement, lazy } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import {
  BrowserRouter,
  MemoryRouter,
  Route,
  Routes,
  useLocation,
  useNavigate,
} from 'react-router-dom';
import { QueryClientProvider, type QueryClient } from '@tanstack/react-query';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createQueryClient } from '../../src/lib/queryClient';
import { queryKeys } from '../../src/lib/queryKeys';
import type { StudioRow } from '../../src/lib/supabase';
import type { Listing } from '../../shared/types';

(
  globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }
).IS_REACT_ACT_ENVIRONMENT = true;

const mocks = vi.hoisted(() => ({
  fetchMyStudio: vi.fn(),
  fetchMyListingBySlug: vi.fn(),
  createListing: vi.fn(),
  updateListing: vi.fn(),
  showToast: vi.fn(),
  track: vi.fn(),
  userId: 'u1' as string | null,
}));

vi.mock('../../src/services/analytics', () => ({ track: mocks.track }));
vi.mock('../../src/services/studioService', () => ({
  fetchMyStudio: mocks.fetchMyStudio,
  updateStudioProfile: vi.fn(),
}));
vi.mock('../../src/services/hostListingsService', () => ({
  fetchMyListingBySlug: mocks.fetchMyListingBySlug,
  createListingWithSessions: mocks.createListing,
  updateListingWithSessions: mocks.updateListing,
  uploadListingAsset: vi.fn(),
}));
vi.mock('../../src/store/appStore', () => ({
  useAppStore: () => ({ profile: { id: 'u1' }, showToast: mocks.showToast }),
}));
vi.mock('../../src/store/auth', () => {
  const session = () => ({
    authLoading: false,
    user: mocks.userId ? { id: mocks.userId } : null,
    getUserId: () => mocks.userId,
    dbProfile: null,
    dbStudio: null,
  });
  return { useAuthSession: session, useAccount: session };
});

import HostListingFormPage from '../../src/pages/host/HostListingFormPage';
import { makeWorkshop } from './fixtures';

const studio = {
  id: 's1',
  owner_id: 'u1',
  name: 'Ari Clay Studio',
  bio: 'Clay studio in Ari.',
  teaching_categories: ['Craft'],
  custom_categories: [],
  verification_status: 'approved',
  default_google_maps_url: 'https://maps.app.goo.gl/ari-clay',
} as unknown as StudioRow;

const unverified = {
  ...studio,
  verification_status: 'unverified',
} as unknown as StudioRow;

function makeListing(slug: string, over: Partial<Listing> = {}): Listing {
  return makeWorkshop({
    id: `id-${slug}`,
    slug,
    title: `Clay ${slug.toUpperCase()}`,
    categories: ['Craft'],
    googleMapsUrl: 'https://maps.app.goo.gl/gate-a',
    price: 500,
    images: [
      { url: 'a.jpg', alt: 'A' },
      { url: 'b.jpg', alt: 'B' },
      { url: 'c.jpg', alt: 'C' },
    ],
    cancellationPolicyCode: 'non_refundable',
    isHostCreated: true,
    status: 'published',
    slots: { '2099-12-20': ['10:00'] },
    sessions: [],
    promptPayQr: { qrImageUrl: 'https://img.test/old.png' },
    ...over,
  });
}

let container: HTMLDivElement;
let root: Root;
let client: QueryClient;
let navigateTo: (path: string) => void;
let path: string;

function Nav() {
  navigateTo = useNavigate();
  path = useLocation().pathname;
  return null;
}

async function settle() {
  await act(async () => {
    for (let i = 0; i < 6; i += 1) await new Promise((r) => setTimeout(r, 0));
  });
}

async function mount(at: string, strict = false) {
  const page = createElement(HostListingFormPage);
  const app = createElement(
    QueryClientProvider,
    { client },
    createElement(
      MemoryRouter,
      { initialEntries: [at] },
      createElement(Nav),
      createElement(
        Routes,
        null,
        createElement(Route, { path: '/host/new', element: page }),
        createElement(Route, { path: '/host/:slug/edit', element: page }),
        createElement(Route, { path: '/host', element: 'HOST HOME' }),
        createElement(Route, { path: '/host/verify', element: 'VERIFY' }),
      ),
    ),
  );
  await act(async () =>
    root.render(strict ? createElement(StrictMode, null, app) : app),
  );
  await settle();
}

async function go(to: string) {
  await act(async () => navigateTo(to));
  await settle();
}

const button = (label: string) =>
  [...container.querySelectorAll('button')].find(
    (b) => b.textContent?.trim() === label,
  )!;

const back = () => (button('Back') ?? button('Cancel'))!;

async function press(label: string) {
  await act(async () => button(label).click());
  await settle();
}

const titleInput = () =>
  container.querySelector<HTMLInputElement>('#wizard-workshop-title')!;

async function typeTitle(value: string) {
  await act(async () => {
    Object.getOwnPropertyDescriptor(
      HTMLInputElement.prototype,
      'value',
    )!.set!.call(titleInput(), value);
    titleInput().dispatchEvent(new Event('input', { bubbles: true }));
  });
}

// The save waits until the test ends it
function delaySave(mock = mocks.updateListing) {
  let resolve: (result: unknown) => void = () => {};
  mock.mockImplementation(() => new Promise((r) => (resolve = r)));
  return async (error: string | null = null) => {
    await act(async () =>
      resolve({ listing: error ? null : makeListing('a'), error }),
    );
    await settle();
  };
}

const toasts = () => mocks.showToast.mock.calls.map((call) => call[0]);

beforeEach(() => {
  container = document.createElement('div');
  document.body.appendChild(container);
  root = createRoot(container);
  client = createQueryClient();
  Element.prototype.scrollIntoView = vi.fn();
  Element.prototype.scrollTo = vi.fn();
  mocks.userId = 'u1';
  mocks.fetchMyStudio.mockReset().mockResolvedValue({ studio, error: null });
  mocks.fetchMyListingBySlug
    .mockReset()
    .mockImplementation(async (slug: string) => ({
      listing: makeListing(slug),
      studio,
      error: null,
    }));
  mocks.createListing.mockReset();
  mocks.updateListing.mockReset();
  mocks.showToast.mockReset();
  mocks.track.mockReset();
});

afterEach(() => {
  act(() => root.unmount());
  container.remove();
});

describe('Listing form: the Back arrow during a save', () => {
  it('is disabled until a failed save ends, then works again', async () => {
    const endSave = delaySave();
    await mount('/host/a/edit?step=preview');
    expect(back().disabled).toBe(false);
    await act(async () => button('Save changes').click());
    expect(back().disabled).toBe(true);
    await settle();
    expect(back().disabled).toBe(true);

    await endSave('Network is down');
    expect(path).toBe('/host/a/edit');
    expect(back().disabled).toBe(false);
    expect(toasts()).toEqual([]);
    await act(async () => {
      navigateTo('/host');
    });
    expect(path).toBe('/host');
  });

  it('stays enabled on another Listing while the first save runs', async () => {
    delaySave();
    await mount('/host/a/edit?step=preview');
    await press('Save changes');
    await go('/host/b/edit');

    expect(back().disabled).toBe(false);
  });

  it('keeps the page change of a save that ends on its open form', async () => {
    const endSave = delaySave();
    await mount('/host/a/edit?step=preview', true);
    await press('Save changes');
    await endSave();

    expect(path).toBe('/host');
    expect(toasts()).toEqual(['Workshop changes published']);
  });
});

describe('Listing form: a save that ends after its form closed', () => {
  it.each([
    ['/host/b/edit', 'works', null, 'Clay A was saved'],
    ['/host/b/edit', 'fails', 'Network is down', 'Clay A was not saved'],
    ['/host/new', 'works', null, 'Clay A was saved'],
    ['/host/new', 'fails', 'Network is down', 'Clay A was not saved'],
  ])(
    'stays on %s with its edits when the save %s',
    async (to, _, error, message) => {
      const endSave = delaySave();
      await mount('/host/a/edit?step=preview');
      await press('Save changes');
      await go(to);
      await typeTitle('Typed on the second form');
      await endSave(error);

      expect(path).toBe(to);
      expect(titleInput().value).toBe('Typed on the second form');
      expect(toasts()).toEqual([message]);
    },
  );

  it('names a new Listing and still tracks and caches it', async () => {
    const endSave = delaySave(mocks.createListing);
    client.setQueryData(queryKeys.hostListings('u1'), {
      listings: [],
      studio,
    });
    await mount('/host/new');
    await typeTitle('  Night market walk ');
    await press('Save & exit');
    await go('/host/b/edit');
    await endSave();

    expect(path).toBe('/host/b/edit');
    expect(toasts()).toEqual(['Night market walk was saved']);
    expect(mocks.track).toHaveBeenCalledWith('listing_created');
    expect(client.getQueryData(queryKeys.hostListings('u1'))).toMatchObject({
      listings: [{ id: 'id-a' }],
    });
  });

  it.each([
    [null, 'Clay A was saved'],
    ['Network is down', 'Clay A was not saved'],
  ])(
    'does not go to verification after "save draft and verify" (%s)',
    async (error, message) => {
      const endSave = delaySave();
      mocks.fetchMyListingBySlug.mockImplementation(async (slug: string) => ({
        listing: makeListing(slug, { status: 'paused', price: 500 }),
        studio: unverified,
        error: null,
      }));
      await mount('/host/a/edit?step=pricing');
      await press('Save draft & verify Studio');
      await go('/host/b/edit');
      await endSave(error);

      expect(path).toBe('/host/b/edit');
      expect(toasts()).toEqual([message]);
    },
  );

  it.each([
    ['changed', 'u2', null],
    ['changed', 'u2', 'Network is down'],
    ['signed out', null, null],
    ['signed out', null, 'Network is down'],
  ])('shows no toast when the User %s (%s, %s)', async (_, next, error) => {
    const endSave = delaySave();
    await mount('/host/a/edit?step=preview');
    await press('Save changes');
    mocks.userId = next;
    await go('/host/b/edit');
    await endSave(error);

    expect(path).toBe('/host/b/edit');
    expect(toasts()).toEqual([]);
  });
});

describe('Listing form: a move to a page that is still loading', () => {
  // The URL changes, but the old form stays on screen until the lazy page arrives
  const Pending = lazy(() => new Promise<never>(() => {}));

  async function mountBrowser(at: string) {
    window.history.replaceState(null, '', at);
    const page = createElement(HostListingFormPage);
    await act(async () =>
      root.render(
        createElement(
          QueryClientProvider,
          { client },
          createElement(
            BrowserRouter,
            null,
            createElement(Nav),
            createElement(
              Suspense,
              { fallback: 'LOADING' },
              createElement(
                Routes,
                null,
                createElement(Route, {
                  path: '/host/:slug/edit',
                  element: page,
                }),
                createElement(Route, {
                  path: '/slow',
                  element: createElement(Pending),
                }),
              ),
            ),
          ),
        ),
      ),
    );
    await settle();
  }

  const expectStillLoading = () => {
    expect(window.location.pathname).toBe('/slow');
    expect(back()).not.toBeNull();
  };

  afterEach(() => window.history.replaceState(null, '', '/'));

  it.each([
    ['works', null, 'Clay A was saved'],
    ['fails', 'Network is down', 'Clay A was not saved'],
  ])('does not move the Host when the save %s', async (_, error, message) => {
    const endSave = delaySave();
    await mountBrowser('/host/a/edit?step=preview');
    await press('Save changes');
    await go('/slow');
    expectStillLoading();
    await endSave(error);

    expectStillLoading();
    expect(toasts()).toEqual([message]);
  });

  it('counts a move made while the form still validates', async () => {
    const endSave = delaySave();
    await mountBrowser('/host/a/edit?step=preview');
    await act(async () => {
      button('Save changes').click();
      navigateTo('/slow');
    });
    await settle();
    await endSave();

    expectStillLoading();
    expect(toasts()).toEqual(['Clay A was saved']);
  });

  it('does not go to verification after "save draft and verify"', async () => {
    const endSave = delaySave();
    mocks.fetchMyListingBySlug.mockResolvedValue({
      listing: makeListing('a', { status: 'paused', price: 500 }),
      studio: unverified,
      error: null,
    });
    await mountBrowser('/host/a/edit?step=pricing');
    await press('Save draft & verify Studio');
    await go('/slow');
    await endSave();

    expectStillLoading();
    expect(toasts()).toEqual(['Clay A was saved']);
  });
});

describe('Listing form: a save that throws', () => {
  // The form rethrows: collect it, so the test run does not count it as its own error
  const thrown: unknown[] = [];
  const collect = (reason: unknown) => thrown.push(reason);
  let others: NodeJS.UnhandledRejectionListener[];

  beforeEach(() => {
    thrown.length = 0;
    others = process.listeners('unhandledRejection');
    process.removeAllListeners('unhandledRejection');
    process.on('unhandledRejection', collect);
  });

  afterEach(() => {
    process.removeAllListeners('unhandledRejection');
    others.forEach((listener) => process.on('unhandledRejection', listener));
  });

  function delayThrow() {
    let reject: (reason: Error) => void = () => {};
    mocks.updateListing.mockImplementation(
      () => new Promise((_, r) => (reject = r)),
    );
    return async () => {
      await act(async () => reject(new Error('offline')));
      await settle();
    };
  }

  it('says the Listing was not saved after the Host left', async () => {
    const endSave = delayThrow();
    await mount('/host/a/edit?step=preview');
    await press('Save changes');
    await go('/host/b/edit');
    await endSave();

    expect(path).toBe('/host/b/edit');
    expect(toasts()).toEqual(['Clay A was not saved']);
    expect(thrown).toHaveLength(1);
  });

  it('shows no new toast on the open form', async () => {
    const endSave = delayThrow();
    await mount('/host/a/edit?step=preview');
    await press('Save changes');
    await endSave();

    expect(path).toBe('/host/a/edit');
    expect(toasts()).toEqual([]);
    expect(back().disabled).toBe(false);
    expect(thrown).toHaveLength(1);
  });

  it('does not say "not saved" when the cache update throws', async () => {
    const endSave = delaySave();
    await mount('/host/a/edit?step=preview');
    await press('Save changes');
    await go('/host/b/edit');
    const cancel = vi
      .spyOn(client, 'cancelQueries')
      .mockRejectedValue(new Error('cache'));
    await endSave();

    expect(cancel).toHaveBeenCalled();
    expect(toasts()).toEqual([]);
    expect(thrown).toHaveLength(1);
  });
});

describe('Listing form: Back while the screen after a save still loads', () => {
  // Host Studio and verification, not downloaded yet
  let arrive: () => void;
  let Studio: ReturnType<typeof lazy>;

  async function mountStudio(at: string) {
    Studio = lazy(
      () =>
        new Promise<{ default: () => string }>((resolve) => {
          arrive = () => resolve({ default: () => 'HOST HOME' });
        }),
    );
    window.history.replaceState(null, '', at);
    const page = createElement(HostListingFormPage);
    await act(async () =>
      root.render(
        createElement(
          QueryClientProvider,
          { client },
          createElement(
            BrowserRouter,
            null,
            createElement(Nav),
            createElement(
              Suspense,
              { fallback: 'LOADING' },
              createElement(
                Routes,
                null,
                createElement(Route, { path: '/host/new', element: page }),
                createElement(Route, {
                  path: '/host/:slug/edit',
                  element: page,
                }),
                createElement(Route, {
                  path: '/host',
                  element: createElement(Studio),
                }),
              ),
            ),
          ),
        ),
      ),
    );
    await settle();
  }

  // jsdom runs a traversal in a later task
  async function browserBack() {
    await act(async () => {
      const popped = new Promise((r) =>
        window.addEventListener('popstate', r, { once: true }),
      );
      window.history.back();
      await popped;
    });
    await settle();
  }

  async function finishLoading() {
    await act(async () => arrive());
    await settle();
  }

  afterEach(() => window.history.replaceState(null, '', '/'));

  it('frees the save button of an edited Listing', async () => {
    const endSave = delaySave();
    await mountStudio('/host/a/edit?step=preview');
    await press('Save changes');
    await endSave();
    expect(window.location.pathname).toBe('/host');

    await browserBack();
    expect(window.location.pathname).toBe('/host/a/edit');
    expect(button('Save changes').disabled).toBe(false);
    await press('Save changes');
    expect(mocks.updateListing).toHaveBeenCalledTimes(2);
  });

  it('sends a saved new Listing on, and saves no second one', async () => {
    mocks.createListing.mockResolvedValue({
      listing: makeListing('a'),
      error: null,
    });
    await mountStudio('/host/new');
    await typeTitle('Night market walk');
    await press('Save & exit');
    expect(window.location.pathname).toBe('/host');

    await browserBack();
    expect(window.location.pathname).toBe('/host');
    expect(button('Save & exit').disabled).toBe(true);
    await finishLoading();

    expect(container.textContent).toBe('HOST HOME');
    expect(mocks.createListing).toHaveBeenCalledTimes(1);
  });
});
