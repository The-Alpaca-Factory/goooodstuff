// @vitest-environment jsdom
import { createElement, act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { MemoryRouter, Route, Routes, useNavigate } from 'react-router-dom';
import { QueryClientProvider, type QueryClient } from '@tanstack/react-query';
import { createQueryClient } from '../../src/lib/queryClient';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { StudioRow } from '../../src/lib/supabase';
import type { Listing, Session } from '../../shared/types';

(
  globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }
).IS_REACT_ACT_ENVIRONMENT = true;

const mocks = vi.hoisted(() => ({
  fetchMyStudio: vi.fn(),
  submitHostApplication: vi.fn(),
  updateStudioProfile: vi.fn(),
  saveStudioDefaultLocation: vi.fn(),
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
  submitHostApplication: mocks.submitHostApplication,
  updateStudioProfile: mocks.updateStudioProfile,
  saveStudioDefaultLocation: mocks.saveStudioDefaultLocation,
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

const TITLE = '#wizard-workshop-title';
const DESCRIPTION = '#wizard-workshop-description';
const PRICE = '#host-price';

const E = {
  images: 'Add at least 3 photos.',
  title: 'Enter a workshop title.',
  description: 'Add a description for guests.',
  slots: 'Add at least 1 upcoming session date and time.',
  qr: 'Upload a Static PromptPay QR for this paid workshop before publishing (or save as a draft).',
};

let container: HTMLDivElement;
let root: Root;
let client: QueryClient;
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

async function refreshReads() {
  await act(async () => void client.invalidateQueries());
  await settle();
}

function setAuth(patch: Record<string, unknown> = {}) {
  mocks.auth = {
    authLoading: false,
    user: { id: 'u1' },
    getUserId: () => 'u1',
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

function stepPanel(stepId: string): HTMLElement {
  return field<HTMLElement>(`[data-wizard-step="${stepId}"]`);
}

async function click(el: Element | undefined) {
  await act(async () => (el as HTMLElement).click());
  await settle();
}

async function press(label: string) {
  await click(button(label));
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

async function scheduleFutureRound() {
  await click(container.querySelector('button[aria-label="Next month"]')!);
  const days = [
    ...container.querySelectorAll(
      '[data-wizard-step="dates"] button[aria-pressed]',
    ),
  ].filter((b) => !(b as HTMLButtonElement).disabled);
  await click(days[0]);
  await press('Add start time');
  await press('Apply times');
}

function text() {
  return container.textContent ?? '';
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
    images: [
      { url: 'a.jpg', alt: 'A' },
      { url: 'b.jpg', alt: 'B' },
      { url: 'c.jpg', alt: 'C' },
    ],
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
  Element.prototype.scrollIntoView = vi.fn();
  Element.prototype.scrollTo = vi.fn();
  mocks.profile = { id: 'u1', name: 'Host' };
  mocks.fetchMyStudio
    .mockReset()
    .mockResolvedValue({ studio: unverified, error: null });
  mocks.submitHostApplication
    .mockReset()
    .mockResolvedValue({ studio: unverified, error: null });
  mocks.updateStudioProfile
    .mockReset()
    .mockResolvedValue({ studio: approved, error: null });
  mocks.saveStudioDefaultLocation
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
  it('starts returning host on Step 04 with empty title, ฿0, and Studio defaults', async () => {
    await mount('/host/new');
    expect(stepPanel('about').hidden).toBe(false);
    expect(field(TITLE).value).toBe('');
    expect(field(DESCRIPTION).value).toBe('');
    expect(field(PRICE).value).toBe('0');
    expect(text()).toContain('Save & exit');
  });

  it('shows the Complete studio profile gate for a new host without Studio instead of redirecting away', async () => {
    mocks.fetchMyStudio.mockResolvedValue({ studio: null, error: null });
    await mount('/host/new');
    expect(text()).toContain(
      'Let’s complete your studio profile before creating a workshop',
    );
    expect(stepPanel('about').closest('[hidden]')).not.toBeNull();
  });
});

describe('Listing form: loading an existing Listing', () => {
  it('fills every wizard field from the Listing', async () => {
    serveListings({ a: makeListing() });
    await mount('/host/a/edit?step=preview');
    expect(field(TITLE).value).toBe('Clay A');
    expect(field(DESCRIPTION).value).toBe('Clay A intro');
    expect(field(PRICE).value).toBe('500');
    expect(text()).toContain('Save changes');
    expect(text()).toContain('Non-refundable');
  });

  it('shows the second Listing when the form is opened on another one', async () => {
    serveListings({
      a: makeListing(),
      b: makeListing({
        id: 'l2',
        slug: 'b',
        title: 'Clay B',
        price: 700,
      }),
    });
    await mount('/host/a/edit');
    await type(TITLE, 'Typed over A');
    await go('/host/b/edit');
    expect(field(TITLE).value).toBe('Clay B');
    expect(field(PRICE).value).toBe('700');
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
    await mount('/host/a/edit?step=preview');
    await press('Save changes');
    expect(button('Saving...').disabled).toBe(true);
    await refreshReads();
    expect(mocks.fetchMyListingBySlug).toHaveBeenCalledTimes(2);
    expect(button('Saving...').disabled).toBe(true);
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
    await mount('/host/a/edit?step=preview');
    serveListings({ a: makeListing({ sessions: [shown, later] }) });
    await refreshReads();
    await press('Save changes');
    expect(mocks.updateListing.mock.calls[0]![1].loadedSessions).toEqual([
      { id: 'ss1', startsAt: shown.startsAt },
    ]);
  });

  it('keeps the buttons disabled when another Listing loads during a save', async () => {
    serveListings({
      a: makeListing(),
      b: makeListing({ id: 'l2', slug: 'b', title: 'Clay B' }),
    });
    mocks.updateListing.mockReturnValue(new Promise(() => {}));
    await mount('/host/a/edit?step=preview');
    await press('Save changes');
    await go('/host/b/edit?step=preview');
    expect(field(TITLE).value).toBe('Clay B');
    expect(button('Saving...').disabled).toBe(true);
  });
});

describe('Listing form: validation, saving & draft after failed publish', () => {
  it('saves a new Listing as a draft via Save & exit', async () => {
    await mount('/host/new');
    await type(TITLE, '  Matcha Lab ');
    await press('Save & exit');
    expect(mocks.createListing).toHaveBeenCalledTimes(1);
    expect(mocks.createListing.mock.calls[0]![0]).toMatchObject({
      ownerId: 'u1',
      title: 'Matcha Lab',
      status: 'paused',
    });
    expect(mocks.track).toHaveBeenCalledWith('listing_created');
    expect(mocks.showToast).toHaveBeenCalledWith('Workshop saved as draft');
    expect(text()).toContain('HOST HOME');
  });

  it('stops a published paid Listing of an unverified Studio on Preview', async () => {
    serveListings({ a: makeListing() }, unverified);
    await mount('/host/a/edit?step=preview');
    expect(button('Save changes').disabled).toBe(true);
    expect(text()).toContain('Paid workshops require Host Verification');
  });

  it('asks for a QR when publishing a paid Listing on Preview and allows saving as draft', async () => {
    mocks.fetchMyStudio.mockResolvedValue({ studio: approved, error: null });
    await mount('/host/new?step=preview');
    await uploadPhoto('cover-1.jpg');
    await uploadPhoto('cover-2.jpg');
    await uploadPhoto('cover-3.jpg');
    await type(TITLE, 'Lab');
    await type(DESCRIPTION, 'Hands-on session');
    await type(PRICE, '850');
    await scheduleFutureRound();

    await press('Publish workshop');
    expect(text()).toContain(E.qr);
    expect(mocks.createListing).not.toHaveBeenCalled();

    await press('Save & exit');
    expect(mocks.createListing).toHaveBeenCalledTimes(1);
    expect(mocks.createListing.mock.calls[0]![0]).toMatchObject({
      status: 'paused',
      price: 850,
      promptPayQr: null,
    });
  });

  it('shows a server error, keeps values, and allows retrying Save & exit', async () => {
    mocks.createListing.mockResolvedValueOnce({
      listing: null,
      error: 'Server said no',
    });
    await mount('/host/new');
    await type(TITLE, 'Lab');
    await press('Save & exit');
    expect(text()).toContain('Unable to save workshop. Please try again.');
    expect(field(TITLE).value).toBe('Lab');
    await press('Save & exit');
    expect(mocks.createListing).toHaveBeenCalledTimes(2);
  });

  it('refreshes the Listing when only the Session step failed', async () => {
    serveListings({ a: makeListing() });
    mocks.updateListing.mockResolvedValueOnce({
      listing: null,
      error: 'Session step failed',
      listingSaved: true,
    });
    await mount('/host/a/edit?step=preview');
    await press('Save changes');
    expect(mocks.invalidateListing).toHaveBeenCalledExactlyOnceWith('a');
    expect(text()).toContain('Unable to save workshop. Please try again.');
    expect(text()).not.toContain('HOST HOME');
  });

  it('jumps to the first step with errors when Publish workshop fails on Preview', async () => {
    await mount('/host/new?step=preview');
    await press('Publish workshop');
    expect(stepPanel('about').hidden).toBe(false);
    expect(text()).toContain(E.title);
    expect(text()).toContain(E.description);
    expect(text()).toContain(E.images);
    expect(text()).toContain(E.slots);
    expect(mocks.createListing).not.toHaveBeenCalled();
  });
});
