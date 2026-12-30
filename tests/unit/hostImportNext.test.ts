// @vitest-environment jsdom
import { Suspense, act, createElement, lazy } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import {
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

(
  globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }
).IS_REACT_ACT_ENVIRONMENT = true;

const mocks = vi.hoisted(() => ({
  fetchMyStudio: vi.fn(),
  fetchMyListingBySlug: vi.fn(),
  createListing: vi.fn(),
  updateListing: vi.fn(),
  request: vi.fn(),
  showToast: vi.fn(),
  flags: { 'ai-schedule-import': true } as Record<string, boolean> | undefined,
}));

vi.mock('../../src/services/analytics', () => ({ track: vi.fn() }));
vi.mock('../../src/hooks/useFeatureFlag', () => ({
  useFeatureFlag: () => mocks.flags?.['ai-schedule-import'] === true,
  useFeatureFlagsQuery: () => ({ data: mocks.flags, isError: false }),
}));
vi.mock('../../src/services/studioService', () => ({
  fetchMyStudio: mocks.fetchMyStudio,
  submitHostApplication: vi.fn(),
  updateStudioProfile: vi.fn(),
  saveStudioDefaultLocation: vi.fn(),
}));
vi.mock('../../src/services/hostListingsService', () => ({
  fetchMyListingBySlug: mocks.fetchMyListingBySlug,
  createListingWithSessions: mocks.createListing,
  updateListingWithSessions: mocks.updateListing,
  uploadListingAsset: async () => ({
    url: 'https://cdn.test/uploaded.jpg',
    path: 'u1/uploaded.jpg',
    error: null,
  }),
}));
vi.mock('../../src/utils/imageResize', async (orig) => ({
  ...(await orig<typeof import('../../src/utils/imageResize')>()),
  compressListingPhotoToDataUrl: async () => 'data:image/jpeg;base64,eA==',
}));
vi.mock('../../src/services/scheduleImportService', () => ({
  fetchAiCredits: async () => ({ left: 7, resetDate: '2099-02-01' }),
  requestScheduleImport: mocks.request,
}));
vi.mock('../../src/store/appStore', () => ({
  useAppStore: () => ({ profile: { id: 'u1' }, showToast: mocks.showToast }),
}));
vi.mock('../../src/store/auth', () => {
  const session = () => ({
    authLoading: false,
    user: { id: 'u1' },
    getUserId: () => 'u1',
    dbProfile: null,
    dbStudio: null,
  });
  return { useAuthSession: session, useAccount: session };
});

import HostListingFormPage, {
  HostImportNextPage,
} from '../../src/pages/host/HostListingFormPage';
import { makeWorkshop } from './fixtures';

const studio = {
  id: 's1',
  owner_id: 'u1',
  name: 'Ari Clay Studio',
  bio: 'Clay studio in Ari.',
  teaching_categories: ['Craft'],
  custom_categories: [],
  verification_status: 'approved',
  default_meeting_point: 'Soi Ari 4, Bangkok',
  default_google_maps_url: 'https://maps.app.goo.gl/ari-clay',
} as unknown as StudioRow;

const draft = (title: string, date: string, startTime: string) => ({
  title,
  date,
  startTime,
  unclear: false,
  reason: null,
});

let container: HTMLDivElement;
let root: Root;
let client: QueryClient;
let navigateTo: (to: string) => void;
let path: string;

function Nav() {
  navigateTo = useNavigate();
  path = useLocation().pathname;
  return null;
}

async function settle() {
  await act(async () => {
    for (let i = 0; i < 8; i += 1) await new Promise((r) => setTimeout(r, 0));
  });
}

async function mount(at: string, slow = false) {
  const page = createElement(HostListingFormPage);
  const Next = slow ? lazy(() => new Promise<never>(() => {})) : undefined;
  await act(async () =>
    root.render(
      createElement(
        QueryClientProvider,
        { client },
        createElement(
          MemoryRouter,
          { initialEntries: [at] },
          createElement(Nav),
          createElement(
            Suspense,
            { fallback: 'LOADING' },
            createElement(
              Routes,
              null,
              createElement(Route, { path: '/host/new', element: page }),
              createElement(Route, { path: '/host/:slug/edit', element: page }),
              createElement(Route, {
                path: '/host/import-next',
                element: createElement(Next ?? HostImportNextPage),
              }),
              createElement(Route, { path: '/host', element: 'HOST HOME' }),
              createElement(Route, {
                path: '/host/verify',
                element: 'VERIFY',
              }),
            ),
          ),
        ),
      ),
    ),
  );
  await settle();
}

const button = (text: string) =>
  [...document.querySelectorAll('button')].find((b) =>
    b.textContent?.trim().startsWith(text),
  )!;
const dialog = () => document.querySelector<HTMLElement>('[role="dialog"]')!;
const title = () =>
  document.querySelector<HTMLInputElement>('#wizard-workshop-title')!;
const sheetTitle = () =>
  document.querySelector<HTMLInputElement>('#schedule-import-workshop')!;
const pick = (label: string) =>
  [...dialog().querySelectorAll('label')]
    .find((l) => l.textContent?.startsWith(label))!
    .querySelector('input')!;

async function click(element: HTMLElement) {
  await act(async () => element.click());
  await settle();
}
const press = (text: string) => click(button(text));

async function type(element: HTMLElement, value: string) {
  const prototype = Object.getPrototypeOf(element) as object;
  await act(async () => {
    Object.getOwnPropertyDescriptor(prototype, 'value')!.set!.call(
      element,
      value,
    );
    element.dispatchEvent(new Event('input', { bubbles: true }));
  });
}

async function readSchedule() {
  await press('Text');
  await type(dialog().querySelector('textarea')!, 'classes');
  await press('Read schedule');
}

async function openFromRow(workshop: string) {
  await press('Import your workshops');
  if (button('Use your last import')) await press('Use your last import');
  else await readSchedule();
  await click(pick(workshop));
  await press('Next: check the dates');
}

async function removeDates() {
  for (;;) {
    const scheduledChip = document.querySelector<HTMLElement>(
      '[data-wizard-step="dates"] [class*="bg-secondary/50"] button',
    );
    if (!scheduledChip) return;
    await click(scheduledChip);
    for (;;) {
      const remove = document.querySelector<HTMLElement>(
        '[aria-label^="Remove "][aria-label*=" on "]',
      );
      if (!remove) break;
      await click(remove);
    }
  }
}

const offered = () =>
  [...document.querySelectorAll('[aria-label^="Create "]')].map((b) =>
    b.getAttribute('aria-label'),
  );

beforeEach(() => {
  container = document.createElement('div');
  document.body.appendChild(container);
  root = createRoot(container);
  client = createQueryClient();
  Element.prototype.scrollIntoView = vi.fn();
  Element.prototype.scrollTo = vi.fn();
  mocks.flags = { 'ai-schedule-import': true };
  mocks.fetchMyStudio.mockReset().mockResolvedValue({ studio, error: null });
  mocks.fetchMyListingBySlug.mockReset().mockResolvedValue({
    listing: makeWorkshop({ id: 'id-b', slug: 'b', isHostCreated: true }),
    studio,
    error: null,
  });
  mocks.createListing.mockReset().mockImplementation(async (input) => ({
    listing: makeWorkshop({ id: 'id-n', slug: 'n', title: input.title }),
    error: null,
  }));
  mocks.updateListing.mockReset().mockResolvedValue({
    listing: makeWorkshop({ id: 'id-b', slug: 'b' }),
    error: null,
  });
  mocks.request.mockReset().mockResolvedValue({
    ok: true,
    result: {
      sessions: [
        draft('Candle Making', '2099-01-09', '13:00'),
        draft('Clay Night', '2099-01-10', '18:30'),
      ],
      titlesWithoutTime: [],
      pastDropped: 0,
    },
  });
  mocks.showToast.mockReset();
});

afterEach(async () => {
  await act(async () => root.unmount());
  container.remove();
});

describe('the titles a saved Listing used', () => {
  it('counts a row title that the saved Listing still has', async () => {
    await mount('/host/new');
    await openFromRow('Candle Making');
    await press('Use title and 1 date');
    await removeDates();
    await press('Save & exit');

    expect(offered()).toEqual(['Create Clay Night']);
  });

  it('offers again a row title that was replaced and has no date left', async () => {
    await mount('/host/new');
    await openFromRow('Candle Making');
    await press('Use title and 1 date');
    await removeDates();
    await openFromRow('Clay Night');
    await press('Use title and 1 date');
    await press('Save & exit');

    expect(offered()).toEqual(['Create Candle Making']);
  });
});

describe('where Import is offered', () => {
  const locked = 'Verify your studio to use Import';

  it.each(['approved', 'unverified'])(
    'shows the import row on New Workshop for an %s Studio',
    async (verification_status) => {
      mocks.fetchMyStudio.mockResolvedValue({
        studio: { ...studio, verification_status },
        error: null,
      });
      await mount('/host/new');

      expect(button('Import your workshops')).toBeDefined();
      expect(document.body.textContent!.split(locked)).toHaveLength(
        verification_status === 'approved' ? 1 : 2,
      );
    },
  );

  it('hides the new-workshop import row when editing an existing Listing', async () => {
    mocks.fetchMyListingBySlug.mockResolvedValue({
      listing: makeWorkshop({ id: 'id-b', slug: 'b', isHostCreated: true }),
      studio,
      error: null,
    });
    await mount('/host/b/edit');

    expect(button('Import your workshops')).toBeUndefined();
  });
});

describe('a title the Host typed', () => {
  it.each(['in the form', 'in the check step'])(
    'typed %s, stays through a second import',
    async (where) => {
      await mount('/host/new');
      if (where === 'in the form') await type(title(), 'Evening candles');
      await openFromRow('Candle Making');
      if (where !== 'in the form') {
        await type(sheetTitle(), 'Evening candles');
      }
      await press('Use title and 1 date');
      expect(title().value).toBe('Evening candles');

      await removeDates();
      await openFromRow('Clay Night');
      expect(sheetTitle().value).toBe('Evening candles');
    },
  );

  it('is not the title the schedule gave', async () => {
    await mount('/host/new');
    await openFromRow('Candle Making');
    await press('Use title and 1 date');

    await removeDates();
    await openFromRow('Clay Night');
    expect(sheetTitle().value).toBe('Clay Night');
  });
});

describe('the save buttons while the next screen loads', () => {
  async function saveImported(slow: boolean) {
    await mount('/host/new', slow);
    await openFromRow('Candle Making');
    await press('Use title and 1 date');
    await press('Save & exit');
  }

  it('stay locked, so a second tap saves nothing', async () => {
    await saveImported(true);
    expect(button('Save & exit').disabled).toBe(true);
    expect(mocks.createListing).toHaveBeenCalledTimes(1);
  });

  it('unlock on the next form', async () => {
    await saveImported(true);
    await act(async () => navigateTo('/host/b/edit?step=preview'));
    await settle();
    expect(button('Save changes').disabled).toBe(false);
  });

  it('unlock after a failed save', async () => {
    mocks.createListing.mockResolvedValue({
      listing: null,
      error: 'Network is down',
    });
    await saveImported(false);
    expect(button('Save & exit').disabled).toBe(false);
    await press('Save & exit');
    expect(mocks.createListing).toHaveBeenCalledTimes(2);
  });
});

describe('the flag and the other ways a save ends', () => {
  async function importCandle() {
    await mount('/host/new');
    await openFromRow('Candle Making');
    await press('Use title and 1 date');
  }

  it('goes to Host Studio when the flag went off before the save', async () => {
    await importCandle();
    mocks.flags = { 'ai-schedule-import': false };
    await press('Save & exit');

    expect(path).toBe('/host');
    expect(mocks.showToast).toHaveBeenCalledWith('Workshop saved as draft');
  });

  it.each([
    [{ 'ai-schedule-import': false }, '/host'],
    [undefined, '/host/import-next'],
  ])('opens the next screen with flags %o at %s', async (flags, at) => {
    client.setQueryData(queryKeys.lastScheduleImport('u1'), {
      sessions: [draft('Clay Night', '2099-01-10', '18:30')],
      titlesWithoutTime: [],
      pastDropped: 0,
      saved: { title: 'Candle Making', published: false },
    });
    mocks.flags = flags;
    await mount('/host/import-next');

    expect(path).toBe(at);
    expect(offered()).toEqual([]);
  });

  it('leaves for Host Studio when the flags never answer', async () => {
    mocks.flags = undefined;
    vi.useFakeTimers({ shouldAdvanceTime: true });
    await mount('/host/import-next');
    expect(path).toBe('/host/import-next');
    await act(async () => vi.advanceTimersByTimeAsync(5_100));
    vi.useRealTimers();

    expect(path).toBe('/host');
  });

  it('says a published Listing is published', async () => {
    await importCandle();
    const input = document.querySelector<HTMLInputElement>(
      'input[aria-label="Upload workshop photos"]',
    )!;
    Object.defineProperty(input, 'files', {
      value: [
        new File(['x'], 'cover-1.jpg', { type: 'image/jpeg' }),
        new File(['y'], 'cover-2.jpg', { type: 'image/jpeg' }),
        new File(['z'], 'cover-3.jpg', { type: 'image/jpeg' }),
      ],
    });
    await act(async () =>
      input.dispatchEvent(new Event('change', { bubbles: true })),
    );
    await settle();
    await type(
      document.querySelector('#wizard-workshop-description')!,
      'Pour a soy candle.',
    );
    await act(async () => navigateTo('/host/new?step=preview'));
    await settle();
    await press('Publish workshop');

    expect(document.querySelector('h1')!.textContent).toBe(
      'Candle Making is published',
    );
  });

  it('goes to verification, not the next screen, on "save draft and verify"', async () => {
    await importCandle();
    await act(async () => {
      client.setQueryData(queryKeys.hostStudio('u1'), {
        studio: { ...studio, verification_status: 'unverified' },
      });
    });
    await settle();
    await type(document.querySelector('#host-price')!, '500');
    await settle();
    await press('Save draft & verify Studio');

    expect(path).toBe('/host/verify');
  });
});

describe('choosing another workshop', () => {
  const candle = ['09', '10', '11', '12', '13'].map((day) =>
    draft('Candle Making', `2099-01-${day}`, '13:00'),
  );
  const clay = [
    draft('Clay Night', '2099-01-09', '13:00'),
    draft('Clay Night', '2099-01-20', '18:30'),
  ];
  const schedule = (sessions: ReturnType<typeof draft>[]) =>
    mocks.request.mockResolvedValue({
      ok: true,
      result: { sessions, titlesWithoutTime: [], pastDropped: 0 },
    });

  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date('2099-01-01T09:00:00+07:00'));
    schedule([...candle, ...clay]);
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  const link = () => button('Choose another workshop');
  const scheduledDays = () =>
    [
      ...document.querySelectorAll(
        '[data-wizard-step="dates"] [class*="bg-secondary/50"] button',
      ),
    ].map((b) => b.textContent?.trim() ?? '');

  async function importCandle(uses: number) {
    await openFromRow('Candle Making');
    await press(`Use title and ${uses} date`);
  }

  async function chooseClay() {
    await click(link());
    await click(pick('Clay Night'));
    await press('Next: check the dates');
  }

  it('swaps imported workshop on confirm and offers remaining workshop after Save & exit', async () => {
    await mount('/host/new');
    await importCandle(5);
    const before = scheduledDays();
    expect(before).toHaveLength(5);

    await click(link());
    await press('Back');
    expect(dialog()).toBeNull();
    await chooseClay();
    expect(scheduledDays()).toEqual(before);
    await click(
      dialog().querySelector<HTMLElement>('button[aria-label="Close Import"]')!,
    );
    expect(scheduledDays()).toEqual(before);
    expect(title().value).toBe('Candle Making');

    await chooseClay();
    await press('Use title and 2 dates');
    expect(scheduledDays()).toHaveLength(2);
    expect(title().value).toBe('Clay Night');
    expect(mocks.request).toHaveBeenCalledTimes(1);

    await press('Save & exit');
    expect(offered()).toEqual(['Create Candle Making']);
  });

  it('changes nothing when every new date has started by the confirm', async () => {
    schedule([...candle, draft('Clay Night', '2099-01-02', '10:00')]);
    await mount('/host/new');
    await importCandle(5);
    const before = scheduledDays();
    await chooseClay();
    vi.setSystemTime(new Date('2099-01-03T09:00:00+07:00'));
    await press('Use title and 1 date');

    expect(mocks.showToast).toHaveBeenCalledWith(
      'Those dates have already started. Nothing changed.',
    );
    expect(dialog()).toBeNull();
    expect(scheduledDays()).toEqual(before);
    expect(title().value).toBe('Candle Making');
  });

  it('opens no sheet once the other workshops have started', async () => {
    await mount('/host/new');
    await importCandle(5);
    const before = scheduledDays();
    vi.setSystemTime(new Date('2099-02-01T09:00:00+07:00'));
    await click(link());

    expect(dialog()).toBeNull();
    expect(scheduledDays()).toEqual(before);
    expect(link()).toBeUndefined();
  });

  it('has no link for a schedule with one workshop', async () => {
    schedule(candle);
    await mount('/host/new');
    await press('Import your workshops');
    await readSchedule();
    await press('Use title and 5 dates');

    expect(document.body.textContent).toContain('5 dates filled in');
    expect(link()).toBeUndefined();
  });

  it.each([
    'the flag is off',
    'the result is gone',
    'the Studio is not approved',
  ])('has no link once %s', async (why) => {
    await mount('/host/new');
    await importCandle(5);
    expect(link()).toBeDefined();

    if (why === 'the flag is off')
      mocks.flags = { 'ai-schedule-import': false };
    if (why === 'the result is gone') {
      client.removeQueries({
        queryKey: queryKeys.lastScheduleImport('u1'),
      });
    }
    if (why === 'the Studio is not approved') {
      mocks.fetchMyStudio.mockResolvedValue({
        studio: { ...studio, verification_status: 'unverified' },
        error: null,
      });
      await act(() =>
        client.invalidateQueries({ queryKey: queryKeys.hostStudio('u1') }),
      );
    }
    await type(title(), 'Anything');

    expect(document.body.textContent).toContain('5 dates filled in');
    expect(link()).toBeUndefined();
  });
});
