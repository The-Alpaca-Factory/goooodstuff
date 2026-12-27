// @vitest-environment jsdom
import { createElement, act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { MemoryRouter, Route, Routes, useNavigate } from 'react-router-dom';
import { QueryClientProvider, type QueryClient } from '@tanstack/react-query';
import { createQueryClient } from '../../src/lib/queryClient';
import { queryKeys } from '../../src/lib/queryKeys';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { StudioRow } from '../../src/lib/supabase';
import type { Listing, Session } from '../../shared/types';

(
  globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }
).IS_REACT_ACT_ENVIRONMENT = true;

const mocks = vi.hoisted(() => ({
  fetchMyStudio: vi.fn(),
  updateStudioProfile: vi.fn(),
  fetchMyListingBySlug: vi.fn(),
  createListing: vi.fn(),
  updateListing: vi.fn(),
  uploadListingAsset: vi.fn(),
  compressListingPhotoToDataUrl: vi.fn(),
  showToast: vi.fn(),
  track: vi.fn(),
  invalidateListing: vi.fn(),
  profile: {} as Record<string, unknown>,
  auth: {} as Record<string, unknown>,
}));

vi.mock('../../src/services/analytics', () => ({ track: mocks.track }));
vi.mock('../../src/services/listingPrefetch', async (orig) => ({
  ...(await orig<typeof import('../../src/services/listingPrefetch')>()),
  invalidateListingCache: mocks.invalidateListing,
}));
vi.mock('../../src/services/studioService', () => ({
  fetchMyStudio: mocks.fetchMyStudio,
  updateStudioProfile: mocks.updateStudioProfile,
}));
vi.mock('../../src/services/hostListingsService', () => ({
  fetchMyListingBySlug: mocks.fetchMyListingBySlug,
  createListingWithSessions: mocks.createListing,
  updateListingWithSessions: mocks.updateListing,
  uploadListingAsset: mocks.uploadListingAsset,
}));
vi.mock('../../src/utils/imageResize', async (orig) => ({
  ...(await orig<typeof import('../../src/utils/imageResize')>()),
  compressListingPhotoToDataUrl: mocks.compressListingPhotoToDataUrl,
}));
vi.mock('../../src/store/appStore', () => ({
  useAppStore: () => ({
    profile: mocks.profile,
    showToast: mocks.showToast,
  }),
}));
vi.mock('../../src/store/auth', () => ({
  useAuthSession: () => mocks.auth,
  useAccount: () => mocks.auth,
}));

import HostListingFormPage from '../../src/pages/host/HostListingFormPage';
import { makeWorkshop } from './fixtures';

const unverified = {
  id: 's1',
  owner_id: 'u1',
  name: 'Fetched Studio',
  bio: 'Fetched bio',
  primary_neighborhood: 'Ari',
  teaching_categories: ['Craft'],
  custom_categories: ['Wheel Throwing'],
  verification_status: 'unverified',
  default_meeting_point: 'Soi Ari 4',
  default_meeting_note: 'Green gate',
  default_google_maps_url: 'https://maps.app.goo.gl/ari-studio',
} as unknown as StudioRow;

const approved = {
  ...unverified,
  verification_status: 'approved',
} as unknown as StudioRow;

const approvedNoLocation = {
  ...approved,
  default_meeting_point: null,
  default_meeting_note: null,
  default_google_maps_url: null,
} as unknown as StudioRow;

const TITLE = '#host-workshop-title';
const CUSTOM_CATEGORIES = '#host-custom-categories';
const DESCRIPTION = '#host-description';
const TAKE_HOME = '#host-take-home';
const MAPS_URL = '#host-google-maps-url';
const ARRIVAL = '#host-arrival-directions';
const PRICE = '#host-price';

const E = {
  images: 'Add at least 1 photo.',
  title: 'Enter a workshop title.',
  categories: 'Select at least 1 category or add a custom specialty.',
  description: 'Add a description for guests.',
  maps: 'Enter a valid https:// Google Maps link (e.g. https://maps.app.goo.gl/...).',
  price: 'Enter ฿0 for a free workshop or a valid THB price.',
  slots: 'Add at least 1 upcoming session date and time.',
  qr: 'Upload a Static PromptPay QR for this paid workshop before publishing (or save as a draft).',
};

let container: HTMLDivElement;
let root: Root;
let client: QueryClient;
let scrolledTo: Element[];
let navigateTo: (path: string) => void;

function Nav() {
  navigateTo = useNavigate();
  return null;
}

function tree(path: string) {
  return createElement(
    MemoryRouter,
    { initialEntries: [path] },
    createElement(Nav),
    createElement(
      Routes,
      null,
      createElement(Route, {
        path: '/host/new',
        element: createElement(HostListingFormPage),
      }),
      createElement(Route, {
        path: '/host/:slug/edit',
        element: createElement(HostListingFormPage),
      }),
      createElement(Route, {
        path: '/host',
        element: createElement('div', null, 'HOST HOME'),
      }),
      createElement(Route, {
        path: '/onboarding/host',
        element: createElement('div', null, 'HOST ONBOARDING'),
      }),
    ),
  );
}

// Query hands results to React through zero-delay timers
async function settle() {
  await act(async () => {
    for (let i = 0; i < 6; i += 1) await new Promise((r) => setTimeout(r, 0));
  });
}

async function mount(path: string) {
  await act(async () =>
    root.render(createElement(QueryClientProvider, { client }, tree(path))),
  );
  await settle();
}

async function go(path: string) {
  await act(async () => navigateTo(path));
  await settle();
}

// What a tab return does once the Studio and Listing reads refresh: a new read of everything
async function refreshReads() {
  await act(async () => void client.invalidateQueries());
  await settle();
}

function setAuth(patch: Record<string, unknown> = {}) {
  mocks.auth = {
    authLoading: false,
    user: { id: 'u1' },
    dbProfile: null,
    dbStudio: null,
    ...patch,
  };
}

function field<T extends Element = HTMLInputElement>(selector: string): T {
  return container.querySelector(selector) as T;
}

async function type(selector: string, value: string) {
  const el = field<HTMLInputElement | HTMLTextAreaElement>(selector);
  const proto =
    el instanceof HTMLTextAreaElement
      ? HTMLTextAreaElement.prototype
      : HTMLInputElement.prototype;
  await act(async () => {
    Object.getOwnPropertyDescriptor(proto, 'value')!.set!.call(el, value);
    el.dispatchEvent(new Event('input', { bubbles: true }));
  });
}

function button(label: string) {
  return [...container.querySelectorAll('button')].find(
    (b) => b.textContent?.trim() === label,
  )!;
}

function buttonIncluding(label: string) {
  return [...container.querySelectorAll('button')].find((b) =>
    b.textContent?.trim().includes(label),
  )!;
}

function labelled(label: string) {
  return container.querySelector(`[aria-label="${label}"]`) as HTMLElement;
}

async function click(el: Element | undefined) {
  await act(async () => (el as HTMLElement).click());
  await settle();
}

async function press(label: string) {
  await click(button(label));
}

async function goToStep(step: 1 | 2 | 3) {
  const labels = {
    1: '1. Details',
    2: '2. Schedule & Price',
    3: '3. Policy & Payment',
  } as const;
  await click(buttonIncluding(labels[step]));
}

async function scheduleFixedRound(time: string) {
  const calendar = container.querySelector('[aria-label="Month calendar"]');
  const days = [
    ...(calendar?.querySelectorAll('button:not([disabled])') ?? []),
  ];
  const targetDay = days[days.length - 1] ?? days[0];
  if (!targetDay) {
    await click(labelled('Next month'));
    const nextDays = [
      ...(container
        .querySelector('[aria-label="Month calendar"]')
        ?.querySelectorAll('button:not([disabled])') ?? []),
    ];
    await click(nextDays[0]);
  } else {
    await click(targetDay);
  }
  await press(time);
  await click(buttonIncluding('Apply'));
}

async function uploadPhoto(name = 'cover.jpg') {
  const input = field<HTMLInputElement>(
    'input[aria-label="Upload workshop photos"]',
  );
  await act(async () => {
    Object.defineProperty(input, 'files', {
      configurable: true,
      value: [new File(['x'], name, { type: 'image/jpeg' })],
    });
    input.dispatchEvent(new Event('change', { bubbles: true }));
  });
  await settle();
}

function text() {
  return container.textContent ?? '';
}

function pressed(label: string) {
  return buttonIncluding(label).getAttribute('aria-pressed');
}

function makeListing(over: Partial<Listing> = {}): Listing {
  return makeWorkshop({
    id: 'l1',
    slug: 'a',
    title: 'Clay A',
    tagline: 'Tag A',
    category: 'Culture',
    categories: ['Culture'],
    customCategories: [],
    neighborhood: 'Ari',
    meetingPoint: 'Gate A',
    meetingNote: 'Note A',
    googleMapsUrl: 'https://maps.app.goo.gl/gate-a',
    highlights: ['All materials included'],
    hostName: 'Host A',
    hostBio: 'Bio A',
    price: 500,
    youthPrice: 500,
    youthAllowed: false,
    youthNote: 'Adults only (18+)',
    durationHours: 3,
    maxGroupSize: 5,
    images: [{ url: 'a.jpg', alt: 'A' }],
    about: {
      intro: 'Clay A intro',
      steps: [{ title: 'S1', description: 'D1' }],
      included: ['I1'],
      takeHome: 'TH',
      goodToKnow: ['G1'],
    },
    reviews: [],
    cancellationPolicy: 'Free',
    cancellationPolicyCode: 'non_refundable',
    level: 'All levels',
    isHostCreated: true,
    status: 'published',
    slots: { '2099-12-20': ['10:00'] },
    sessions: [],
    promptPayQr: { qrImageUrl: 'qr.png' },
    ...over,
  });
}

function serveListings(
  listings: Record<string, Listing>,
  studio: StudioRow | null = approved,
) {
  mocks.fetchMyListingBySlug.mockImplementation(async (slug: string) => ({
    listing: listings[slug] ? { ...listings[slug] } : null,
    studio,
    error: null,
  }));
}

beforeEach(() => {
  container = document.createElement('div');
  document.body.appendChild(container);
  root = createRoot(container);
  client = createQueryClient();
  scrolledTo = [];
  Element.prototype.scrollIntoView = function () {
    scrolledTo.push(this);
  };
  Element.prototype.scrollTo = vi.fn();
  mocks.profile = { id: 'u1', name: 'Host' };
  mocks.fetchMyStudio
    .mockReset()
    .mockResolvedValue({ studio: unverified, error: null });
  mocks.updateStudioProfile
    .mockReset()
    .mockResolvedValue({ studio: approved, error: null });
  mocks.fetchMyListingBySlug.mockReset();
  mocks.createListing
    .mockReset()
    .mockResolvedValue({ listing: makeListing({ slug: 'x' }), error: null });
  mocks.updateListing
    .mockReset()
    .mockResolvedValue({ listing: makeListing({ slug: 'x' }), error: null });
  mocks.compressListingPhotoToDataUrl
    .mockReset()
    .mockResolvedValue('data:image/jpeg;base64,abc');
  mocks.uploadListingAsset.mockReset().mockResolvedValue({
    url: 'https://cdn.test/uploaded.jpg',
    path: 'u1/uploaded.jpg',
    error: null,
  });
  mocks.showToast.mockReset();
  mocks.track.mockReset();
  mocks.invalidateListing.mockReset();
  setAuth();
});

afterEach(() => {
  act(() => root.unmount());
  container.remove();
});

describe('Listing form: new Listing defaults', () => {
  it('starts with empty photos, 0 sessions, ฿0, Adults only, and single Studio category', async () => {
    await mount('/host/new');
    expect(field(TITLE).value).toBe('');
    expect(field(DESCRIPTION).value).toBe('');
    expect(field(TAKE_HOME).value).toBe('');
    expect(field(PRICE).value).toBe('0');
    expect(pressed('Craft')).toBe('true');
    expect(pressed('Beginner friendly')).toBe('true');
    expect(pressed('2 hrs')).toBe('true');
    expect(labelled('Kids workshop').getAttribute('aria-checked')).toBe(
      'false',
    );
    expect(text()).toContain('Intended for adults · 18+');
    expect(text()).toContain('8');
    expect(text()).toContain('Non-refundable');
    expect(text()).toContain(
      'Any cancellation or reschedule must be arranged directly',
    );
    expect(labelled('Remove photo 1')).toBeNull();
    expect(text()).toContain('0/8');
    expect(text()).toContain('0 sessions across 0 days');
    expect(text()).toContain('SAVE DRAFT');
    expect(text()).toContain('At Studio');
  });

  it('fills untouched Studio category and location when the Studio loads again without overwriting typed fields', async () => {
    mocks.fetchMyStudio.mockResolvedValue({
      studio: {
        ...unverified,
        teaching_categories: ['Craft', 'Food'],
        default_google_maps_url: null,
      } as unknown as StudioRow,
      error: null,
    });
    await mount('/host/new');
    expect(pressed('Craft')).toBe('false');
    expect(field(MAPS_URL)).not.toBeNull();

    await type(TITLE, 'Typed title');
    mocks.fetchMyStudio.mockResolvedValue({
      studio: unverified,
      error: null,
    });
    await refreshReads();
    expect(field(TITLE).value).toBe('Typed title');
    expect(pressed('Craft')).toBe('true');
    expect(text()).toContain('At Studio');
  });

  it('does not overwrite categories the Host already toggled when the Studio loads again', async () => {
    await mount('/host/new');
    await click(buttonIncluding('Food'));
    mocks.fetchMyStudio.mockResolvedValue({
      studio: {
        ...unverified,
        teaching_categories: ['Wellness'],
      } as unknown as StudioRow,
      error: null,
    });
    await refreshReads();
    expect(pressed('Food')).toBe('true');
    expect(pressed('Wellness')).toBe('false');
  });
});

describe('Listing form: loading an existing Listing', () => {
  it('fills every wizard field from the Listing', async () => {
    serveListings({ a: makeListing() });
    await mount('/host/a/edit');
    expect(field(TITLE).value).toBe('Clay A');
    expect(pressed('Culture')).toBe('true');
    expect(field(DESCRIPTION).value).toBe('Clay A intro');
    expect(field(TAKE_HOME).value).toBe('TH');
    expect(pressed('All levels')).toBe('true');
    expect(pressed('All materials included')).toBe('true');
    expect(field(MAPS_URL).value).toBe('https://maps.app.goo.gl/gate-a');
    expect(field(ARRIVAL).value).toBe('Note A');
    expect(field(PRICE).value).toBe('500');
    expect(labelled('Kids workshop').getAttribute('aria-checked')).toBe(
      'false',
    );
    expect(pressed('3 hrs')).toBe('true');
    expect(text()).toContain('Policy: Non-refundable');
    expect(text()).toContain('SAVE CHANGES');
    expect(text()).not.toContain('SAVE DRAFT');
  });

  it('opens custom categories and kids age range from an existing Listing', async () => {
    serveListings({
      a: makeListing({
        category: 'Other',
        categories: [],
        customCategoryLabel: 'Perfume',
        customCategories: ['Perfume', 'Candles'],
        youthAllowed: true,
        youthNote: 'Ages 6–12',
      }),
    });
    await mount('/host/a/edit');
    expect(field(CUSTOM_CATEGORIES).value).toBe('Perfume, Candles');
    expect(field('#host-youth-min-age').value).toBe('6');
    expect(field('#host-youth-max-age').value).toBe('12');
  });

  it('shows the second Listing when the form is opened on another one', async () => {
    serveListings({
      a: makeListing(),
      b: makeListing({
        id: 'l2',
        slug: 'b',
        title: 'Clay B',
        price: 700,
        googleMapsUrl: 'https://maps.app.goo.gl/gate-b',
        category: 'Craft',
        categories: ['Craft'],
        promptPayQr: undefined,
        about: {
          intro: 'Intro B',
          steps: [{ title: 'B1', description: 'BD' }],
          included: ['BI'],
          takeHome: 'BTH',
          goodToKnow: ['BG'],
        },
      }),
    });
    await mount('/host/a/edit');
    await type(TITLE, 'Typed over A');
    await go('/host/b/edit');
    expect(field(TITLE).value).toBe('Clay B');
    expect(field(PRICE).value).toBe('700');
    expect(field(MAPS_URL).value).toBe('https://maps.app.goo.gl/gate-b');
    expect(field(TAKE_HOME).value).toBe('BTH');
    expect(pressed('Craft')).toBe('true');
  });

  it('clears errors and the save error when another Listing loads', async () => {
    serveListings({
      a: makeListing(),
      b: makeListing({ id: 'l2', slug: 'b', title: 'Clay B' }),
    });
    await mount('/host/a/edit');
    await type(TITLE, '');
    await press('SAVE CHANGES');
    expect(text()).toContain(E.title);
    await go('/host/b/edit');
    expect(text()).not.toContain(E.title);
    expect(field(TITLE).value).toBe('Clay B');
  });

  it("shows the not-found screen for a Listing that is not the Host's", async () => {
    serveListings({ a: makeListing({ isHostCreated: false }) });
    await mount('/host/a/edit');
    expect(text()).toContain('Workshop not found');
  });
});

describe('Listing form: refetch and switching during a save', () => {
  it('keeps the buttons disabled and sends one update across a refetch', async () => {
    serveListings({ a: makeListing() });
    let finish!: (value: unknown) => void;
    mocks.updateListing.mockReturnValue(
      new Promise((resolve) => {
        finish = resolve;
      }),
    );
    await mount('/host/a/edit');
    await press('SAVE CHANGES');
    expect(button('SAVING...').disabled).toBe(true);
    await refreshReads();
    expect(mocks.fetchMyListingBySlug).toHaveBeenCalledTimes(2);
    expect(button('SAVING...').disabled).toBe(true);
    await act(async () => finish({ listing: makeListing(), error: null }));
    expect(mocks.updateListing).toHaveBeenCalledTimes(1);
    expect(text()).toContain('HOST HOME');
  });

  it('sends the Sessions the form shows, not those of a later read', async () => {
    const at = (id: string, day: string) => ({
      id,
      startsAt: `${day}T03:00:00.000Z`,
      dateIso: day,
      startTime: '10:00',
      status: 'open',
      bookedSeats: 0,
    });
    const shown = at('ss1', '2099-12-20') as Session;
    const later = at('ss2', '2099-12-27') as Session;
    serveListings({ a: makeListing({ sessions: [shown] }) });
    mocks.updateListing.mockResolvedValue({ listing: null, error: 'stop' });
    await mount('/host/a/edit');
    serveListings({ a: makeListing({ sessions: [shown, later] }) });
    await refreshReads();
    await press('SAVE CHANGES');
    expect(mocks.updateListing.mock.calls[0]![1].loadedSessions).toEqual([
      { id: 'ss1', startsAt: shown.startsAt },
    ]);
  });

  it.each(['published', 'paused'] as const)(
    'counts what two failed saves added to a %s Listing as its own',
    async (status) => {
      const session = (id: string, day: string) =>
        ({
          id,
          startsAt: `${day}T03:00:00.000Z`,
          dateIso: day,
          startTime: '10:00',
          status: 'open',
          bookedSeats: 0,
        }) as Session;
      const shown = session('ss1', '2099-12-20');
      const inserted = session('ss2', '2099-12-21');
      const lost = { id: 'ss3', startsAt: '2099-12-22T03:00:00.000Z' };
      serveListings({ a: makeListing({ status, sessions: [shown] }) });
      const failure = { listing: null, error: 'stop', listingSaved: true };
      mocks.updateListing
        .mockResolvedValueOnce({ ...failure, insertedSessions: [inserted] })
        .mockResolvedValueOnce({ ...failure, unconfirmedSessions: [lost] })
        .mockResolvedValue(failure);
      await mount('/host/a/edit');
      const label = status === 'paused' ? 'PUBLISH WORKSHOP' : 'SAVE CHANGES';
      if (status === 'paused') await goToStep(3);
      for (let i = 0; i < 3; i += 1) await press(label);
      const sent = mocks.updateListing.mock.calls.map((call) => call[1]);
      expect(sent).toHaveLength(3);
      expect(sent[2].loadedSessions).toEqual(
        [shown, inserted, lost].map(({ id, startsAt }) => ({ id, startsAt })),
      );
      expect(sent[2].removedSessionTimes).toEqual(['2099-12-22|10:00']);
    },
  );

  it('keeps the buttons disabled when another Listing loads during a save', async () => {
    serveListings({
      a: makeListing(),
      b: makeListing({ id: 'l2', slug: 'b', title: 'Clay B' }),
    });
    mocks.updateListing.mockReturnValue(new Promise(() => {}));
    await mount('/host/a/edit');
    await press('SAVE CHANGES');
    await go('/host/b/edit');
    expect(field(TITLE).value).toBe('Clay B');
    expect(button('SAVING...').disabled).toBe(true);
  });
});

describe('Listing form: validation and step jumping', () => {
  it('shows every publish error, jumps to Step 1, and counts them', async () => {
    mocks.fetchMyStudio.mockResolvedValue({
      studio: {
        ...approvedNoLocation,
        teaching_categories: [],
      } as unknown as StudioRow,
      error: null,
    });
    await mount('/host/new');
    await goToStep(3);
    await press('PUBLISH WORKSHOP');

    for (const message of [
      E.images,
      E.title,
      E.categories,
      E.description,
      E.maps,
      E.slots,
    ]) {
      expect(text()).toContain(message);
    }
    expect(text()).not.toContain(E.qr);
    expect(text()).toContain('Please fix 6 highlighted fields above');
    expect(mocks.createListing).not.toHaveBeenCalled();
    // Only the form's own area scrolls: scrollIntoView would move the app shell too
    expect(Element.prototype.scrollTo).toHaveBeenCalled();
    expect(scrolledTo).toEqual([]);
  });

  it('asks for a QR only when publishing a paid Listing on Step 3', async () => {
    mocks.fetchMyStudio.mockResolvedValue({ studio: approved, error: null });
    await mount('/host/new');
    await uploadPhoto();
    await type(TITLE, 'Lab');
    await type(DESCRIPTION, 'Hands-on session');
    await goToStep(2);
    await type(PRICE, '500');
    await scheduleFixedRound('10:00');
    await goToStep(3);
    await press('PUBLISH WORKSHOP');
    expect(text()).toContain(E.qr);
    expect(mocks.createListing).not.toHaveBeenCalled();

    await press('SAVE DRAFT');
    expect(mocks.createListing).toHaveBeenCalledTimes(1);
  });

  it('stops a published paid Listing of an unverified Studio with a message', async () => {
    serveListings({ a: makeListing() }, unverified);
    await mount('/host/a/edit');
    expect(button('SAVE CHANGES').disabled).toBe(true);
    expect(button('SAVE DRAFT')).toBeUndefined();
    expect(text()).toContain('Paid workshops require Host Verification');
  });
});

describe('Listing form: clearing errors', () => {
  async function failPublish() {
    mocks.fetchMyStudio.mockResolvedValue({
      studio: {
        ...approvedNoLocation,
        teaching_categories: [],
      } as unknown as StudioRow,
      error: null,
    });
    await mount('/host/new');
    await goToStep(2);
    await type(PRICE, '');
    await goToStep(3);
    await press('PUBLISH WORKSHOP');
  }

  it('clears title, description, and Google Maps errors only on valid values', async () => {
    await failPublish();
    await type(TITLE, '  ');
    expect(text()).toContain(E.title);
    await type(TITLE, 'Lab');
    expect(text()).not.toContain(E.title);

    await type(DESCRIPTION, '  ');
    expect(text()).toContain(E.description);
    await type(DESCRIPTION, 'Fun workshop');
    expect(text()).not.toContain(E.description);

    await type(MAPS_URL, 'http://not-https.test');
    expect(text()).toContain(E.maps);
    await type(MAPS_URL, 'https://maps.app.goo.gl/valid');
    expect(text()).not.toContain(E.maps);
  });

  it('clears photos, categories, schedule, and price+QR errors when fixed', async () => {
    await failPublish();
    expect(text()).toContain(E.images);
    await uploadPhoto();
    expect(text()).not.toContain(E.images);

    await click(buttonIncluding('Craft'));
    expect(text()).not.toContain(E.categories);

    await goToStep(2);
    await scheduleFixedRound('10:00');
    expect(text()).not.toContain(E.slots);

    await type(PRICE, '-5');
    expect(text()).toContain(E.price);
    await type(PRICE, '0');
    expect(text()).not.toContain(E.price);
  });

  it('clears the QR error with Set Free (฿0)', async () => {
    mocks.fetchMyStudio.mockResolvedValue({ studio: approved, error: null });
    await mount('/host/new');
    await uploadPhoto();
    await type(TITLE, 'Lab');
    await type(DESCRIPTION, 'Desc');
    await goToStep(2);
    await type(PRICE, '900');
    await scheduleFixedRound('10:00');
    await goToStep(3);
    await press('PUBLISH WORKSHOP');
    expect(text()).toContain(E.qr);

    await goToStep(2);
    await press('Set Free (฿0)');
    expect(text()).not.toContain(E.qr);
    expect(field(PRICE).value).toBe('0');
  });

  it('keeps errors when the Studio loads again', async () => {
    await mount('/host/new');
    await press('SAVE DRAFT');
    expect(text()).toContain(E.title);
    await refreshReads();
    expect(mocks.fetchMyStudio).toHaveBeenCalledTimes(2);
    expect(text()).toContain(E.title);
    await type(TITLE, 'Lab');
    expect(text()).not.toContain(E.title);
  });
});

describe('Listing form: saving & double-click protection', () => {
  it('saves a new Listing as a draft with wizard defaults', async () => {
    await mount('/host/new');
    await type(TITLE, '  Matcha Lab ');
    await press('SAVE DRAFT');
    expect(mocks.createListing).toHaveBeenCalledExactlyOnceWith({
      ownerId: 'u1',
      title: 'Matcha Lab',
      tagline: '',
      category: 'Craft',
      categories: ['Craft'],
      customCategoryLabel: undefined,
      customCategories: [],
      neighborhood: 'Ari',
      meetingPoint: 'Soi Ari 4',
      meetingNote: 'Green gate',
      googleMapsUrl: 'https://maps.app.goo.gl/ari-studio',
      highlights: [],
      level: 'Beginner friendly',
      price: 0,
      pricingOptions: [],
      youthAllowed: false,
      youthPrice: 0,
      youthNote: 'Adults only (18+)',
      durationHours: 2,
      maxGroupSize: 8,
      cancellationPolicy: 'non_refundable',
      images: [],
      video: null,
      about: {
        intro: '',
        steps: [],
        included: [],
        goodToKnow: [],
      },
      promptPayQr: null,
      status: 'paused',
      slots: {},
      scheduleConfig: {
        mode: 'fixed',
        capacity: 8,
      },
    });
    expect(mocks.track).toHaveBeenCalledWith('listing_created');
    expect(mocks.showToast).toHaveBeenCalledWith('Workshop saved as draft');
    expect(text()).toContain('HOST HOME');
  });

  it('publishes a new free Listing across all 3 steps', async () => {
    await mount('/host/new');
    await uploadPhoto();
    await type(TITLE, 'Lab');
    await type(DESCRIPTION, 'Line 1\nLine 2');
    await type(TAKE_HOME, 'Handmade cup');
    await press('All levels');
    await goToStep(2);
    await press('3 hrs');
    await click(labelled('Increase capacity'));
    await scheduleFixedRound('10:00');
    await goToStep(3);
    expect(text()).toContain('Non-refundable');
    await press('PUBLISH WORKSHOP');

    expect(mocks.createListing).toHaveBeenCalledTimes(1);
    const input = mocks.createListing.mock.calls[0]![0];
    expect(input).toMatchObject({
      title: 'Lab',
      tagline: 'Line 1 Line 2',
      category: 'Craft',
      categories: ['Craft'],
      level: 'All levels',
      price: 0,
      youthAllowed: false,
      youthPrice: 0,
      durationHours: 3,
      maxGroupSize: 9,
      cancellationPolicy: 'non_refundable',
      promptPayQr: null,
      status: 'published',
    });
    expect(input.about.intro).toBe('Line 1\nLine 2');
    expect(input.about.takeHome).toBe('Handmade cup');
    expect(mocks.showToast).toHaveBeenCalledWith(
      'Workshop published to Discover',
    );
  });

  it('updates an existing Listing and preserves legacy about lists & QR', async () => {
    serveListings({ a: makeListing() });
    await mount('/host/a/edit');
    await type(TITLE, 'Clay A2');
    await press('SAVE CHANGES');
    expect(mocks.updateListing).toHaveBeenCalledExactlyOnceWith('l1', {
      ownerId: 'u1',
      title: 'Clay A2',
      tagline: 'Clay A intro',
      category: 'Culture',
      categories: ['Culture'],
      customCategoryLabel: undefined,
      customCategories: [],
      neighborhood: 'Ari',
      meetingPoint: 'Gate A',
      meetingNote: 'Note A',
      googleMapsUrl: 'https://maps.app.goo.gl/gate-a',
      highlights: ['All materials included'],
      level: 'All levels',
      price: 500,
      pricingOptions: [],
      youthAllowed: false,
      youthPrice: 500,
      youthNote: 'Adults only (18+)',
      durationHours: 3,
      maxGroupSize: 5,
      cancellationPolicy: 'non_refundable',
      images: [{ url: 'a.jpg', alt: 'A' }],
      video: null,
      about: {
        intro: 'Clay A intro',
        steps: [{ title: 'S1', description: 'D1' }],
        included: ['I1'],
        takeHome: 'TH',
        goodToKnow: ['G1'],
      },
      promptPayQr: { qrImageUrl: 'qr.png' },
      status: 'published',
      slots: { '2099-12-20': ['10:00'] },
      scheduleConfig: {
        mode: 'fixed',
        capacity: 5,
      },
      loadedSessions: [],
    });
    expect(mocks.createListing).not.toHaveBeenCalled();
    expect(mocks.track).not.toHaveBeenCalled();
    expect(mocks.showToast).toHaveBeenCalledWith('Workshop changes published');
  });

  it('saves a paused Listing as a draft', async () => {
    serveListings({ a: makeListing({ status: 'paused' }) });
    await mount('/host/a/edit');
    await press('SAVE DRAFT');
    expect(mocks.updateListing.mock.calls[0]![1].status).toBe('paused');
    expect(mocks.showToast).toHaveBeenCalledWith('Workshop saved as draft');
  });

  it('shows a server error, keeps the values and can save again', async () => {
    mocks.createListing.mockResolvedValueOnce({
      listing: null,
      error: 'Server said no',
    });
    await mount('/host/new');
    await type(TITLE, 'Lab');
    await press('SAVE DRAFT');
    expect(text()).toContain('Unable to save workshop. Please try again.');
    expect(field(TITLE).value).toBe('Lab');
    await press('SAVE DRAFT');
    expect(text()).not.toContain('Unable to save workshop. Please try again.');
    expect(mocks.createListing).toHaveBeenCalledTimes(2);
  });

  it('refreshes the Listing and keeps the Session error when only the Session step failed', async () => {
    serveListings({ a: makeListing() });
    mocks.updateListing.mockResolvedValueOnce({
      listing: null,
      error: 'Session step failed',
      listingSaved: true,
    });
    await mount('/host/a/edit');
    await press('SAVE CHANGES');
    expect(mocks.invalidateListing).toHaveBeenCalledExactlyOnceWith('a');
    expect(text()).toContain('Unable to save workshop. Please try again.');
    expect(text()).not.toContain('HOST HOME');
  });

  it('disables buttons while saving and deduplicates rapid clicks', async () => {
    mocks.fetchMyStudio.mockResolvedValue({ studio: approved, error: null });
    mocks.createListing.mockReturnValue(new Promise(() => {}));
    await mount('/host/new');
    await uploadPhoto();
    await type(TITLE, 'Lab');
    await type(DESCRIPTION, 'Desc');
    await goToStep(2);
    await scheduleFixedRound('10:00');
    await goToStep(3);

    const first = button('SAVE DRAFT');
    const next = button('PUBLISH WORKSHOP');
    vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', false);
    first.click();
    for (let i = 0; i < 50; i++) await Promise.resolve();
    next.click();
    for (let i = 0; i < 50; i++) await Promise.resolve();
    vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
    await act(async () => {});
    expect(mocks.createListing).toHaveBeenCalledTimes(1);
  });
});

describe('Listing form: draft after a failed publish', () => {
  async function failPaidPublish() {
    mocks.fetchMyStudio.mockResolvedValue({ studio: approved, error: null });
    await mount('/host/new');
    await uploadPhoto();
    await type(TITLE, 'Lab');
    await type(DESCRIPTION, 'Desc');
    await goToStep(2);
    await type(PRICE, '850');
    await scheduleFixedRound('10:00');
    await goToStep(3);
    await press('PUBLISH WORKSHOP');
    expect(text()).toContain(E.qr);
    expect(mocks.createListing).not.toHaveBeenCalled();
  }

  it('saves as a draft after a failed publish of a paid Listing without a QR', async () => {
    await failPaidPublish();
    await press('SAVE DRAFT');
    expect(mocks.createListing).toHaveBeenCalledTimes(1);
    expect(mocks.createListing.mock.calls[0]![0]).toMatchObject({
      status: 'paused',
      price: 850,
      promptPayQr: null,
    });
    expect(text()).toContain('HOST HOME');
  });

  it('publishes after a failed publish once the price becomes 0', async () => {
    await failPaidPublish();
    await goToStep(2);
    await type(PRICE, '0');
    await goToStep(3);
    await press('PUBLISH WORKSHOP');
    expect(mocks.createListing).toHaveBeenCalledTimes(1);
    expect(mocks.createListing.mock.calls[0]![0]).toMatchObject({
      status: 'published',
      price: 0,
    });
  });

  it('shows the error again when a failed publish is repeated', async () => {
    await failPaidPublish();
    await press('PUBLISH WORKSHOP');
    expect(text()).toContain(E.qr);
    expect(mocks.createListing).not.toHaveBeenCalled();
  });
});

describe('Listing form: a User without a Studio', () => {
  it('goes to Host onboarding before the form shows', async () => {
    mocks.fetchMyStudio.mockResolvedValue({ studio: null, error: null });
    await mount('/host/new');
    expect(text()).toBe('HOST ONBOARDING');
  });

  it('stays when the Studio check fails to load, also when a later read finds none', async () => {
    mocks.fetchMyStudio.mockResolvedValue({ studio: null, error: 'boom' });
    client.setDefaultOptions({ queries: { retry: false } });
    await mount('/host/new');
    expect(field(TITLE)).not.toBeNull();

    mocks.fetchMyStudio.mockResolvedValue({ studio: null, error: null });
    await refreshReads();
    expect(field(TITLE)).not.toBeNull();
    expect(text()).not.toContain('HOST ONBOARDING');
  });

  it('does not decide from a cached "no Studio" while a new read is pending', async () => {
    client.setQueryData(queryKeys.hostStudio('u1'), { studio: null });
    mocks.fetchMyStudio.mockReturnValue(new Promise(() => {}));
    await mount('/host/new');
    expect(text()).not.toContain('HOST ONBOARDING');
  });
});
