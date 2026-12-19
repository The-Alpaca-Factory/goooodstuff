// @vitest-environment jsdom
import { createElement, act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { MemoryRouter, Route, Routes, useNavigate } from 'react-router-dom';
import { QueryClientProvider, type QueryClient } from '@tanstack/react-query';
import { createQueryClient } from '../../src/lib/queryClient';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { StudioRow } from '../../src/lib/supabase';
import type { Listing } from '../../src/types';
import { PRESET_COVER_PHOTOS } from '../../src/data/listings';
import { formatDateShort } from '../../src/utils/format';
import {
  DEFAULT_GOOD_TO_KNOW,
  DEFAULT_INCLUDED,
  DEFAULT_STEPS,
  buildDefaultSessionTimes,
} from '../../src/utils/listingForm';

(
  globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }
).IS_REACT_ACT_ENVIRONMENT = true;

const mocks = vi.hoisted(() => ({
  fetchMyStudio: vi.fn(),
  fetchMyListingBySlug: vi.fn(),
  createListing: vi.fn(),
  updateListing: vi.fn(),
  showToast: vi.fn(),
  refreshPublicListings: vi.fn(),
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
}));
vi.mock('../../src/services/hostListingsService', () => ({
  fetchMyListingBySlug: mocks.fetchMyListingBySlug,
  createListingWithSessions: mocks.createListing,
  updateListingWithSessions: mocks.updateListing,
  uploadListingAsset: vi.fn(),
}));
vi.mock('../../src/store/appStore', () => ({
  useAppStore: () => ({
    profile: mocks.profile,
    showToast: mocks.showToast,
    refreshPublicListings: mocks.refreshPublicListings,
  }),
}));
vi.mock('../../src/store/auth', () => ({
  useAuthSession: () => mocks.auth,
  useAccount: () => mocks.auth,
}));

import HostListingFormPage from '../../src/pages/host/HostListingFormPage';

const unverified = {
  id: 's1',
  owner_id: 'u1',
  name: 'Fetched Studio',
  bio: 'Fetched bio',
  primary_neighborhood: 'Ari',
  verification_status: 'unverified',
} as unknown as StudioRow;
const approved = {
  ...unverified,
  verification_status: 'approved',
} as unknown as StudioRow;

const TITLE = '#host-workshop-title';
const CUSTOM_CATEGORY = '#host-custom-category';
const HOST_NAME = '#host-studio-name';
const HOST_BIO = '#host-studio-bio';
const TAGLINE = '#host-tagline';
const POINT = '#host-meeting-point';
const CUSTOM_AREA = '#host-custom-neighborhood';
const PRICE = '#host-price';
const TAKE_HOME = '#host-take-home';

const E = {
  images: 'Add at least 1 cover photo.',
  title: 'Enter a workshop title.',
  category: 'Enter a custom workshop category.',
  area: 'Enter a Bangkok neighborhood.',
  point: 'Enter a meeting point so guests know where to go.',
  price: 'Enter ฿0 for a free workshop or a valid THB price.',
  slots: 'Add at least 1 date with 1 start time.',
  qr: 'Upload your Static PromptPay QR before publishing a paid workshop (or click SAVE to keep as a draft).',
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
    ),
  );
}

// Query hands results to React through zero-delay timers
async function settle() {
  await act(async () => {
    for (let i = 0; i < 5; i += 1) await new Promise((r) => setTimeout(r, 0));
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

function field(selector: string) {
  return container.querySelector(selector) as HTMLInputElement;
}

async function type(selector: string, value: string) {
  const el = field(selector);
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

function radio(label: string) {
  return [...container.querySelectorAll('button[role="radio"]')].find(
    (b) => b.textContent?.trim() === label,
  ) as HTMLElement;
}

async function toggleGuestInfo() {
  await click(container.querySelector('button[aria-expanded]') as HTMLElement);
}

function labelled(label: string) {
  return container.querySelector(`[aria-label="${label}"]`) as HTMLElement;
}

async function click(el: Element | undefined) {
  await act(async () => (el as HTMLElement).click());
}

async function press(label: string) {
  await click(button(label));
}

function text() {
  return container.textContent ?? '';
}

function pressed(label: string) {
  return button(label).getAttribute('aria-pressed');
}

function makeListing(over: Record<string, unknown> = {}): Listing {
  return {
    id: 'l1',
    slug: 'a',
    title: 'Clay A',
    tagline: 'Tag A',
    category: 'Culture',
    neighborhood: 'Ari',
    meetingPoint: 'Gate A',
    meetingNote: 'Note A',
    hostName: 'Host A',
    hostBio: 'Bio A',
    price: 500,
    youthPrice: 250,
    youthAllowed: false,
    durationHours: 3,
    maxGroupSize: 5,
    images: [{ url: 'a.jpg', alt: 'A' }],
    about: {
      intro: '',
      steps: [{ title: 'S1', description: 'D1' }],
      included: ['I1'],
      takeHome: 'TH',
      goodToKnow: ['G1'],
    },
    cancellationPolicy: 'Free',
    cancellationPolicyCode: 'non_refundable',
    level: 'All levels',
    isHostCreated: true,
    status: 'published',
    slots: { '2026-12-20': ['10:00'] },
    sessions: [],
    promptPayQr: { qrImageUrl: 'qr.png' },
    ...over,
  } as unknown as Listing;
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
  mocks.profile = { id: 'u1', name: 'Host' };
  mocks.fetchMyStudio
    .mockReset()
    .mockResolvedValue({ studio: unverified, error: null });
  mocks.fetchMyListingBySlug.mockReset();
  mocks.createListing
    .mockReset()
    .mockResolvedValue({ listing: { slug: 'x' }, error: null });
  mocks.updateListing
    .mockReset()
    .mockResolvedValue({ listing: { slug: 'x' }, error: null });
  mocks.showToast.mockReset();
  mocks.refreshPublicListings.mockReset().mockResolvedValue(undefined);
  mocks.track.mockReset();
  mocks.invalidateListing.mockReset();
  setAuth();
});

afterEach(() => {
  act(() => root.unmount());
  container.remove();
});

const cover = PRESET_COVER_PHOTOS[0];
const defaultCover = {
  url: cover.url,
  alt: cover.alt,
  caption: cover.caption,
};

describe('Listing form: new Listing defaults', () => {
  it('starts with the defaults and the Studio name and bio', async () => {
    await mount('/host/new');
    expect(field(TITLE).value).toBe('');
    expect(field(HOST_NAME).value).toBe('Fetched Studio');
    expect(field(HOST_BIO).value).toBe('Fetched bio');
    expect(field(TAGLINE).value).toBe('');
    expect(field(POINT).value).toBe('');
    expect(field(PRICE).value).toBe('850');
    expect(pressed('Craft')).toBe('true');
    expect(pressed('Beginner friendly')).toBe('true');
    expect(pressed('2 hrs')).toBe('true');
    expect(radio('Ari').getAttribute('aria-checked')).toBe('true');
    expect(
      labelled('Allow Youth ages 8 to 17').getAttribute('aria-checked'),
    ).toBe('true');
    expect(container.textContent).toContain('8');
    expect(button('24h Free Cancellation').getAttribute('aria-checked')).toBe(
      'true',
    );
    expect(labelled('Remove photo 1')).not.toBeNull();
    expect(labelled('Remove photo 2')).toBeNull();
    expect(field(CUSTOM_CATEGORY)).toBeNull();
    expect(field(CUSTOM_AREA)).toBeNull();
    expect(field(TAKE_HOME)).toBeNull();
    expect(text()).toContain('PUBLISH WORKSHOP');
  });

  it('shows the pre-filled guest information once opened', async () => {
    await mount('/host/new');
    await toggleGuestInfo();
    expect(field(TAKE_HOME).value).toBe(
      'Your finished piece & printed studio guide',
    );
    const inputs = [...container.querySelectorAll('input')].map((i) => i.value);
    for (const step of DEFAULT_STEPS) {
      expect(inputs).toContain(step.title);
      expect(inputs).toContain(step.description);
    }
    for (const item of [...DEFAULT_INCLUDED, ...DEFAULT_GOOD_TO_KNOW]) {
      expect(inputs).toContain(item);
    }
    expect(labelled('Remove step 3')).not.toBeNull();
    expect(labelled('Remove included item 3')).not.toBeNull();
    expect(labelled('Remove note 2')).not.toBeNull();
  });

  it('replaces the default Studio name and fills the bio only when they are empty', async () => {
    mocks.profile = { id: 'u1' };
    await mount('/host/new');
    expect(field(HOST_NAME).value).toBe('Fetched Studio');
    expect(field(HOST_BIO).value).toBe('Fetched bio');
  });

  it('fills the name and bio from the Studio over the saved profile', async () => {
    mocks.profile = { id: 'u1', name: 'Host', hostBio: 'Own bio' };
    await mount('/host/new');
    expect(field(HOST_NAME).value).toBe('Fetched Studio');
    expect(field(HOST_BIO).value).toBe('Fetched bio');
  });

  it('does not fill a Studio name or bio the Host emptied when the Studio loads again', async () => {
    await mount('/host/new');
    await type(HOST_NAME, '');
    await type(HOST_BIO, '');
    mocks.fetchMyStudio.mockResolvedValue({
      studio: { ...unverified, name: 'Newer Studio', bio: 'Newer' },
      error: null,
    });
    await refreshReads();
    expect(field(HOST_NAME).value).toBe('');
    expect(field(HOST_BIO).value).toBe('');
  });

  it('fills a Studio bio the Host did not touch when the Studio loads again', async () => {
    mocks.fetchMyStudio.mockResolvedValue({
      studio: { ...unverified, bio: '' },
      error: null,
    });
    await mount('/host/new');
    expect(field(HOST_BIO).value).toBe('');
    mocks.fetchMyStudio.mockResolvedValue({
      studio: { ...unverified, bio: 'Newer' },
      error: null,
    });
    await refreshReads();
    expect(field(HOST_BIO).value).toBe('Newer');
  });

  it('does not overwrite a typed Studio name when the Studio loads again', async () => {
    await mount('/host/new');
    await type(HOST_NAME, 'Typed Studio');
    mocks.fetchMyStudio.mockResolvedValue({
      studio: { ...unverified, name: 'Newer Studio' },
      error: null,
    });
    setAuth({ dbStudio: { ...unverified, name: 'Newer Studio' } });
    await mount('/host/new');
    expect(field(HOST_NAME).value).toBe('Typed Studio');
  });

  it('prefills Other from the profile custom category', async () => {
    mocks.profile = { id: 'u1', name: 'Host', customCategories: ['Perfume'] };
    await mount('/host/new');
    expect(pressed('Other')).toBe('true');
    expect(field(CUSTOM_CATEGORY).value).toBe('Perfume');
  });
});

describe('Listing form: loading an existing Listing', () => {
  it('fills every field from the Listing', async () => {
    serveListings({ a: makeListing() });
    await mount('/host/a/edit');
    expect(field(TITLE).value).toBe('Clay A');
    expect(pressed('Culture')).toBe('true');
    expect(field(HOST_NAME).value).toBe('Host A');
    expect(field(HOST_BIO).value).toBe('Bio A');
    expect(field(TAGLINE).value).toBe('Tag A');
    expect(pressed('All levels')).toBe('true');
    expect(radio('Ari').getAttribute('aria-checked')).toBe('true');
    expect(field(POINT).value).toBe('Gate A');
    expect((labelled('Arrival directions') as HTMLInputElement).value).toBe(
      'Note A',
    );
    expect(field(PRICE).value).toBe('500');
    expect(
      labelled('Allow Youth ages 8 to 17').getAttribute('aria-checked'),
    ).toBe('false');
    expect(pressed('3 hrs')).toBe('true');
    expect(text()).toContain('Non-refundable');
    expect(button('Non-refundable').getAttribute('aria-checked')).toBe('true');
    expect(field(TAKE_HOME).value).toBe('TH');
    expect(labelled('Remove step 1')).toBeNull();
    expect(text()).toContain('SAVE CHANGES');
  });

  it('opens Other for a custom category and a custom neighborhood', async () => {
    serveListings({
      a: makeListing({
        category: 'Other',
        customCategoryLabel: 'Perfume',
        neighborhood: 'Silom Soi 3',
      }),
    });
    await mount('/host/a/edit');
    expect(field(CUSTOM_CATEGORY).value).toBe('Perfume');
    expect(field(CUSTOM_AREA).value).toBe('Silom Soi 3');
  });

  it('uses the default guest information when the Listing has none', async () => {
    serveListings({
      a: makeListing({
        about: { intro: '', steps: [], included: [], goodToKnow: [] },
      }),
    });
    await mount('/host/a/edit');
    expect(field(TAKE_HOME).value).toBe('');
    expect(labelled('Remove step 3')).not.toBeNull();
    expect(labelled('Remove included item 3')).not.toBeNull();
    expect(labelled('Remove note 2')).not.toBeNull();
  });

  it('shows the second Listing when the form is opened on another one', async () => {
    serveListings({
      a: makeListing(),
      b: makeListing({
        id: 'l2',
        slug: 'b',
        title: 'Clay B',
        hostName: 'Host B',
        price: 700,
        meetingPoint: 'Gate B',
        category: 'Craft',
        promptPayQr: undefined,
        about: {
          intro: '',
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
    expect(field(HOST_NAME).value).toBe('Host B');
    expect(field(PRICE).value).toBe('700');
    expect(field(POINT).value).toBe('Gate B');
    expect(field(TAKE_HOME).value).toBe('BTH');
    expect(pressed('Craft')).toBe('true');
    const inputs = [...container.querySelectorAll('input')].map((i) => i.value);
    expect(inputs).toContain('B1');
    expect(inputs).toContain('BI');
    expect(inputs).toContain('BG');
    expect(inputs).not.toContain('S1');
    expect(inputs).not.toContain('I1');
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

describe('Listing form: lists in the edit form', () => {
  const sameAsDefaults = {
    category: 'Craft',
    price: 850,
    about: {
      intro: '',
      steps: [
        { title: 'Own step 1', description: 'Own desc 1' },
        { title: 'Own step 2', description: 'Own desc 2' },
      ],
      included: ['Own included 1', 'Own included 2'],
      takeHome: 'TH',
      goodToKnow: ['Own tip 1'],
    },
  };

  function inputValues() {
    return [...container.querySelectorAll('input')].map((i) => i.value);
  }

  it('shows and saves the own lists of a Listing that has the new-form category and price', async () => {
    serveListings({ a: makeListing(sameAsDefaults) });
    await mount('/host/a/edit');
    const values = inputValues();
    for (const v of [
      'Own step 1',
      'Own desc 2',
      'Own included 2',
      'Own tip 1',
    ]) {
      expect(values).toContain(v);
    }
    expect(values).not.toContain(DEFAULT_STEPS[0]!.title);
    await type(`input[value="Own step 1"]`, 'Edited step');
    await press('SAVE CHANGES');
    const about = mocks.updateListing.mock.calls[0]![1].about;
    expect(about.steps).toEqual([
      { title: 'Edited step', description: 'Own desc 1' },
      { title: 'Own step 2', description: 'Own desc 2' },
    ]);
    expect(about.included).toEqual(['Own included 1', 'Own included 2']);
    expect(about.goodToKnow).toEqual(['Own tip 1']);
  });

  it('shows the lists of the second Listing when both have the same price and category', async () => {
    serveListings({
      a: makeListing(sameAsDefaults),
      b: makeListing({
        ...sameAsDefaults,
        id: 'l2',
        slug: 'b',
        about: {
          intro: '',
          steps: [{ title: 'B step', description: 'B desc' }],
          included: ['B included'],
          takeHome: 'TH',
          goodToKnow: ['B tip 1', 'B tip 2'],
        },
      }),
    });
    await mount('/host/a/edit');
    await go('/host/b/edit');
    const values = inputValues();
    expect(values).toContain('B step');
    expect(values).toContain('B included');
    expect(values).toContain('B tip 2');
    expect(values).not.toContain('Own step 1');
    expect(values).not.toContain('Own included 1');
  });

  it('keeps focus while typing in a row and adds and removes rows', async () => {
    serveListings({ a: makeListing(sameAsDefaults) });
    await mount('/host/a/edit');
    const input = field(`input[value="Own included 1"]`);
    input.focus();
    await type(`input[value="Own included 1"]`, 'Own included 1!');
    expect(document.activeElement).toBe(
      field(`input[value="Own included 1!"]`),
    );
    await press('Add tip');
    expect(labelled('Remove note 2')).not.toBeNull();
    await click(labelled('Remove note 2'));
    expect(labelled('Remove note 2')).toBeNull();
    await click(labelled('Remove step 1'));
    expect(inputValues()).not.toContain('Own step 1');
  });
});

describe('Listing form: a refetch during a save', () => {
  it('keeps the buttons disabled and sends one update', async () => {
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
});

describe('Listing form: another Listing during a save', () => {
  it('keeps the buttons disabled when the form is filled again during a save', async () => {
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

describe('Listing form: validation', () => {
  it('shows every error on a failed publish and counts them', async () => {
    mocks.fetchMyStudio.mockResolvedValue({ studio: approved, error: null });
    await mount('/host/new');
    await click(labelled('Remove photo 1'));
    await press('Other');
    await press('Other');
    await type(PRICE, '');
    await type(TITLE, '');
    await click(labelled('Clear all sessions on ' + sessionDateLabel(0)));
    await click(labelled('Clear all sessions on ' + sessionDateLabel(1)));
    await press('PUBLISH WORKSHOP');
    for (const message of [
      E.images,
      E.title,
      E.category,
      E.point,
      E.price,
      E.slots,
    ]) {
      expect(text()).toContain(message);
    }
    expect(text()).not.toContain(E.qr);
    expect(text()).toContain('Please fix 6 highlighted fields above');
    expect(mocks.createListing).not.toHaveBeenCalled();
  });

  it('asks for a neighborhood when Other is empty', async () => {
    await mount('/host/new');
    await click(radio('Other'));
    await press('SAVE');
    expect(text()).toContain(E.area);
    expect(text()).toContain('Please fix 3 highlighted fields above');
    await type(CUSTOM_AREA, '   ');
    expect(text()).toContain(E.area);
    await type(CUSTOM_AREA, 'Silom');
    expect(text()).not.toContain(E.area);
  });

  it('asks for a QR only when publishing a paid Listing', async () => {
    mocks.fetchMyStudio.mockResolvedValue({ studio: approved, error: null });
    await mount('/host/new');
    await type(TITLE, 'Lab');
    await type(POINT, 'Door');
    await press('SAVE');
    expect(text()).not.toContain(E.qr);
    expect(mocks.createListing).toHaveBeenCalledTimes(1);
  });

  it('shows the QR error on a failed publish of a paid Listing', async () => {
    mocks.fetchMyStudio.mockResolvedValue({ studio: approved, error: null });
    await mount('/host/new');
    await type(TITLE, 'Lab');
    await type(POINT, 'Door');
    await press('PUBLISH WORKSHOP');
    expect(text()).toContain(E.qr);
    expect(text()).toContain('Please fix 1 highlighted field above');
    expect(mocks.createListing).not.toHaveBeenCalled();
  });

  it('scrolls to the first section with an error', async () => {
    await mount('/host/new');
    await type(POINT, '');
    await press('SAVE');
    const sections = [...container.querySelectorAll('section')];
    const location = sections.find((s) => s.textContent?.includes('Location'));
    const basics = sections.find((s) =>
      s.textContent?.includes('Workshop basics'),
    );
    expect(scrolledTo).toContain(basics);
    expect(scrolledTo).not.toContain(location);
  });

  it('focuses the custom category when only it has an error in Basics', async () => {
    await mount('/host/new');
    await type(TITLE, 'Lab');
    await press('Other');
    await press('SAVE');
    expect(document.activeElement).toBe(field(CUSTOM_CATEGORY));
  });

  it('stops a published paid Listing of an unverified Studio with a message', async () => {
    serveListings({ a: makeListing() }, unverified);
    await mount('/host/a/edit');
    expect(button('SAVE CHANGES').disabled).toBe(true);
    expect(button('SAVE AS DRAFT')).toBeDefined();
  });
});

describe('Listing form: clearing errors', () => {
  async function fail() {
    mocks.fetchMyStudio.mockResolvedValue({ studio: approved, error: null });
    await mount('/host/new');
    await type(TITLE, '');
    await type(POINT, '');
    await type(PRICE, '');
    await click(labelled('Remove photo 1'));
    await press('SAVE');
  }

  it('clears the title and meeting point errors only on real text', async () => {
    await fail();
    await type(TITLE, '  ');
    expect(text()).toContain(E.title);
    await type(TITLE, 'Lab');
    expect(text()).not.toContain(E.title);
    await type(POINT, ' ');
    expect(text()).toContain(E.point);
    await type(POINT, 'Door');
    expect(text()).not.toContain(E.point);
  });

  it('clears the price error only on a valid price', async () => {
    await fail();
    await type(PRICE, '-5');
    expect(text()).toContain(E.price);
    await type(PRICE, '120');
    expect(text()).not.toContain(E.price);
  });

  it('clears the photos error when a photo is added', async () => {
    await fail();
    expect(text()).toContain(E.images);
    await click(
      container.querySelector(`[aria-label^="Select "]`) as HTMLElement,
    );
    expect(text()).not.toContain(E.images);
  });

  it('clears the neighborhood error on a preset and on Other', async () => {
    await mount('/host/new');
    await click(radio('Other'));
    await press('SAVE');
    expect(text()).toContain(E.area);
    await click(radio('Thonglor'));
    expect(text()).not.toContain(E.area);
    await click(radio('Other'));
    await press('SAVE');
    expect(text()).toContain(E.area);
    await click(radio('Other'));
    expect(text()).not.toContain(E.area);
  });

  it('clears the custom category error when a preset category is picked', async () => {
    await mount('/host/new');
    await press('Other');
    await press('SAVE');
    expect(text()).toContain(E.category);
    await type(CUSTOM_CATEGORY, ' ');
    expect(text()).toContain(E.category);
    await type(CUSTOM_CATEGORY, 'Perfume');
    expect(text()).not.toContain(E.category);
    await type(CUSTOM_CATEGORY, '');
    await press('SAVE');
    expect(text()).toContain(E.category);
    await press('Craft');
    expect(text()).not.toContain(E.category);
  });

  it('clears the schedule error when a time is added', async () => {
    await mount('/host/new');
    await click(labelled('Clear all sessions on ' + sessionDateLabel(0)));
    await click(labelled('Clear all sessions on ' + sessionDateLabel(1)));
    await press('SAVE');
    expect(text()).toContain(E.slots);
    await press('10:00');
    expect(text()).not.toContain(E.slots);
  });

  it('clears the price and QR errors together when the price becomes 0', async () => {
    mocks.fetchMyStudio.mockResolvedValue({ studio: approved, error: null });
    await mount('/host/new');
    await type(TITLE, 'Lab');
    await type(POINT, 'Door');
    await type(PRICE, '');
    await press('PUBLISH WORKSHOP');
    await type(PRICE, '100');
    await press('PUBLISH WORKSHOP');
    expect(text()).toContain(E.qr);
    await type(PRICE, '-1');
    await type(PRICE, '0');
    expect(text()).not.toContain(E.qr);
    expect(text()).not.toContain(E.price);
  });

  it('keeps the QR error when the price changes to another paid price', async () => {
    mocks.fetchMyStudio.mockResolvedValue({ studio: approved, error: null });
    await mount('/host/new');
    await type(TITLE, 'Lab');
    await type(POINT, 'Door');
    await press('PUBLISH WORKSHOP');
    expect(text()).toContain(E.qr);
    await type(PRICE, '900');
    expect(text()).toContain(E.qr);
  });

  it('clears the QR error with Set Free', async () => {
    mocks.fetchMyStudio.mockResolvedValue({ studio: approved, error: null });
    await mount('/host/new');
    await type(TITLE, 'Lab');
    await type(POINT, 'Door');
    await press('PUBLISH WORKSHOP');
    expect(text()).toContain(E.qr);
    await press('Set Free (฿0)');
    expect(text()).not.toContain(E.qr);
    expect(field(PRICE).value).toBe('0');
  });

  it('keeps errors when the Studio loads again', async () => {
    await mount('/host/new');
    await type(TITLE, '');
    await press('SAVE');
    expect(text()).toContain(E.title);
    await refreshReads();
    expect(mocks.fetchMyStudio).toHaveBeenCalledTimes(2);
    expect(text()).toContain(E.title);
    await type(TITLE, 'Lab');
    expect(text()).not.toContain(E.title);
  });

  it('keeps typed values when the Studio loads again', async () => {
    await mount('/host/new');
    await type(TITLE, 'Typed title');
    await press('Other');
    await type(CUSTOM_CATEGORY, 'Perfume');
    await press('Craft');
    await toggleGuestInfo();
    await type(TAKE_HOME, 'Typed take home');
    setAuth({ dbStudio: { ...unverified, name: 'Newer' } });
    await mount('/host/new');
    expect(field(TITLE).value).toBe('Typed title');
    expect(field(TAKE_HOME).value).toBe('Typed take home');
    await press('Other');
    expect(field(CUSTOM_CATEGORY).value).toBe('Perfume');
  });
});

function sessionDateLabel(index: number) {
  return formatDateShort(Object.keys(buildDefaultSessionTimes())[index]!);
}

describe('Listing form: saving', () => {
  const baseAbout = {
    steps: DEFAULT_STEPS,
    included: DEFAULT_INCLUDED,
    takeHome: 'Your finished piece & printed studio guide',
    goodToKnow: DEFAULT_GOOD_TO_KNOW,
  };

  it('saves a new Listing as a draft with the default values', async () => {
    await mount('/host/new');
    await type(TITLE, '  Matcha Lab ');
    await type(POINT, ' Front door ');
    await press('SAVE');
    expect(mocks.createListing).toHaveBeenCalledExactlyOnceWith({
      title: 'Matcha Lab',
      tagline: 'Hands-on craft workshop in Ari.',
      category: 'Craft',
      customCategoryLabel: undefined,
      neighborhood: 'Ari',
      meetingPoint: 'Front door',
      meetingNote: undefined,
      level: 'Beginner friendly',
      price: 850,
      youthAllowed: true,
      youthPrice: 425,
      youthNote: '50% off for ages 8–17',
      durationHours: 2,
      maxGroupSize: 8,
      cancellationPolicy: 'free_24h',
      images: [defaultCover],
      video: null,
      about: {
        intro:
          'Join Fetched Studio for a small-group Matcha Lab experience in Ari.',
        ...baseAbout,
      },
      promptPayQr: null,
      status: 'paused',
      slots: buildDefaultSessionTimes(),
    });
    expect(mocks.track).toHaveBeenCalledWith('listing_created');
    expect(mocks.refreshPublicListings).toHaveBeenCalledTimes(1);
    expect(mocks.showToast).toHaveBeenCalledWith('Workshop saved as draft');
    expect(text()).toContain('HOST HOME');
  });

  it('publishes a new free Listing with cleaned custom values', async () => {
    mocks.profile = {
      id: 'u1',
      name: 'Host',
      customCategories: ['  Perfume '],
    };
    await mount('/host/new');
    await type(TITLE, 'Lab');
    await type(POINT, 'Door');
    await type(TAGLINE, ' A tagline ');
    await type('[aria-label="Arrival directions"]', ' By the gate ');
    await click(radio('Other'));
    await type(CUSTOM_AREA, ' Silom Soi 3 ');
    await press('Set Free (฿0)');
    await press('All levels');
    await press('3 hrs');
    await click(labelled('Increase max group size'));
    await click(labelled('Allow Youth ages 8 to 17'));
    await press('Non-refundable');
    await press('PUBLISH WORKSHOP');
    expect(mocks.createListing).toHaveBeenCalledTimes(1);
    const input = mocks.createListing.mock.calls[0]![0];
    expect(input).toMatchObject({
      title: 'Lab',
      tagline: 'A tagline',
      category: 'Other',
      customCategoryLabel: 'Perfume',
      neighborhood: 'Silom Soi 3',
      meetingPoint: 'Door',
      meetingNote: 'By the gate',
      level: 'All levels',
      price: 0,
      youthAllowed: false,
      youthPrice: 0,
      youthNote: 'Adults only (18+)',
      durationHours: 3,
      maxGroupSize: 9,
      cancellationPolicy: 'non_refundable',
      promptPayQr: null,
      status: 'published',
    });
    expect(input.about.intro).toBe('A tagline');
    expect(mocks.showToast).toHaveBeenCalledWith(
      'Workshop published to Discover',
    );
  });

  it('cleans the guest information and drops empty rows', async () => {
    await mount('/host/new');
    await type(TITLE, 'Lab');
    await type(POINT, 'Door');
    await toggleGuestInfo();
    await press('Add step');
    await press('Add item');
    await press('Add tip');
    await click(labelled('Remove step 1'));
    await click(labelled('Remove included item 2'));
    const inputs = [...container.querySelectorAll('input')];
    const included = inputs.find((i) => i.value === DEFAULT_INCLUDED[0])!;
    await type(`#${(included.id = 'inc-first')}`, '  Padded item ');
    await type(TAKE_HOME, '  ');
    await press('SAVE');
    const about = mocks.createListing.mock.calls[0]![0].about;
    expect(about.steps).toEqual([DEFAULT_STEPS[1], DEFAULT_STEPS[2]]);
    expect(about.included).toEqual(['Padded item', DEFAULT_INCLUDED[2]]);
    expect(about.takeHome).toBeUndefined();
    expect(about.goodToKnow).toEqual(DEFAULT_GOOD_TO_KNOW);
  });

  it('updates an existing Listing and keeps its QR', async () => {
    serveListings({ a: makeListing() });
    await mount('/host/a/edit');
    await type(TITLE, 'Clay A2');
    await press('SAVE CHANGES');
    expect(mocks.updateListing).toHaveBeenCalledExactlyOnceWith('l1', {
      title: 'Clay A2',
      tagline: 'Tag A',
      category: 'Culture',
      customCategoryLabel: undefined,
      neighborhood: 'Ari',
      meetingPoint: 'Gate A',
      meetingNote: 'Note A',
      level: 'All levels',
      price: 500,
      youthAllowed: false,
      youthPrice: 500,
      youthNote: 'Adults only (18+)',
      durationHours: 3,
      maxGroupSize: 5,
      cancellationPolicy: 'non_refundable',
      images: [{ url: 'a.jpg', alt: 'A' }],
      video: null,
      about: {
        intro: 'Tag A',
        steps: [{ title: 'S1', description: 'D1' }],
        included: ['I1'],
        takeHome: 'TH',
        goodToKnow: ['G1'],
      },
      promptPayQr: { qrImageUrl: 'qr.png' },
      status: 'published',
      slots: { '2026-12-20': ['10:00'] },
    });
    expect(mocks.createListing).not.toHaveBeenCalled();
    expect(mocks.track).not.toHaveBeenCalled();
    expect(mocks.showToast).toHaveBeenCalledWith('Workshop changes published');
  });

  it('saves a paused Listing as a draft', async () => {
    serveListings({ a: makeListing({ status: 'paused' }) });
    await mount('/host/a/edit');
    await press('SAVE');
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
    await type(POINT, 'Door');
    await press('SAVE');
    expect(text()).toContain('Server said no');
    expect(field(TITLE).value).toBe('Lab');
    expect(mocks.refreshPublicListings).not.toHaveBeenCalled();
    await press('SAVE');
    expect(text()).not.toContain('Server said no');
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
    expect(mocks.refreshPublicListings).toHaveBeenCalledTimes(1);
    expect(text()).toContain('Session step failed');
    expect(text()).not.toContain('HOST HOME');
  });

  it('does not refresh when nothing was saved', async () => {
    serveListings({ a: makeListing() });
    mocks.updateListing.mockResolvedValueOnce({
      listing: null,
      error: 'Not saved',
    });
    await mount('/host/a/edit');
    await press('SAVE CHANGES');
    expect(mocks.invalidateListing).not.toHaveBeenCalled();
    expect(mocks.refreshPublicListings).not.toHaveBeenCalled();
    expect(text()).toContain('Not saved');
  });

  it('uses a generic message when the save returns nothing', async () => {
    mocks.createListing.mockResolvedValueOnce({ listing: null, error: '' });
    await mount('/host/new');
    await type(TITLE, 'Lab');
    await type(POINT, 'Door');
    await press('SAVE');
    expect(text()).toContain('Unable to save workshop. Please try again.');
  });

  it('disables the buttons while saving', async () => {
    let finish!: (value: unknown) => void;
    mocks.createListing.mockReturnValue(
      new Promise((resolve) => {
        finish = resolve;
      }),
    );
    await mount('/host/new');
    await type(TITLE, 'Lab');
    await type(POINT, 'Door');
    await press('SAVE');
    expect(button('SAVING...').disabled).toBe(true);
    expect(button('PUBLISHING...').disabled).toBe(true);
    await act(async () => finish({ listing: { slug: 'x' }, error: null }));
    expect(text()).toContain('HOST HOME');
  });

  it.each(['SAVE', 'PUBLISH WORKSHOP'])(
    'creates one Listing when a second click follows SAVE at once: %s',
    async (second) => {
      mocks.fetchMyStudio.mockResolvedValue({ studio: approved, error: null });
      mocks.createListing.mockReturnValue(new Promise(() => {}));
      await mount('/host/new');
      await type(TITLE, 'Lab');
      await type(POINT, 'Door');
      await press('Set Free (฿0)');
      const first = button('SAVE');
      const next = button(second);
      // act() would hold back the render that disables the buttons
      vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', false);
      first.click();
      for (let i = 0; i < 50; i++) await Promise.resolve();
      next.click();
      for (let i = 0; i < 50; i++) await Promise.resolve();
      vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
      await act(async () => {});
      expect(mocks.createListing).toHaveBeenCalledTimes(1);
    },
  );
});

describe('Listing form: draft after a failed publish', () => {
  async function failPublish() {
    mocks.fetchMyStudio.mockResolvedValue({ studio: approved, error: null });
    await mount('/host/new');
    await type(TITLE, 'Lab');
    await type(POINT, 'Door');
    await press('PUBLISH WORKSHOP');
    expect(text()).toContain(E.qr);
    expect(mocks.createListing).not.toHaveBeenCalled();
  }

  it('saves as a draft after a failed publish of a paid Listing without a QR', async () => {
    await failPublish();
    await press('SAVE');
    expect(mocks.createListing).toHaveBeenCalledTimes(1);
    expect(mocks.createListing.mock.calls[0]![0]).toMatchObject({
      status: 'paused',
      price: 850,
      promptPayQr: null,
    });
    expect(text()).toContain('HOST HOME');
  });

  it('publishes after a failed publish once the price is 0', async () => {
    await failPublish();
    await type(PRICE, '0');
    await press('PUBLISH WORKSHOP');
    expect(mocks.createListing).toHaveBeenCalledTimes(1);
    expect(mocks.createListing.mock.calls[0]![0]).toMatchObject({
      status: 'published',
      price: 0,
    });
  });

  it('shows the error again when a failed publish is repeated', async () => {
    await failPublish();
    await press('PUBLISH WORKSHOP');
    expect(text()).toContain(E.qr);
    expect(mocks.createListing).not.toHaveBeenCalled();
  });
});
