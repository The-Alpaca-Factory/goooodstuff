// @vitest-environment jsdom
import { act, createElement } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { QueryClientProvider, type QueryClient } from '@tanstack/react-query';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createQueryClient } from '../../src/lib/queryClient';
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
  invalidateListing: vi.fn(),
}));

vi.mock('../../src/services/analytics', () => ({ track: mocks.track }));
vi.mock('../../src/services/listingPrefetch', () => ({
  invalidateListingCache: mocks.invalidateListing,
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
  uploadListingAsset: vi.fn(),
}));
vi.mock('../../src/store/appStore', () => ({
  useAppStore: () => ({
    profile: { id: 'u1', name: 'Host' },
    showToast: mocks.showToast,
  }),
}));
vi.mock('../../src/store/auth', () => ({
  useAuthSession: () => ({
    authLoading: false,
    user: { id: 'u1' },
    getUserId: () => 'u1',
  }),
  useAccount: () => ({ dbProfile: null, dbStudio: null }),
}));

import HostListingFormPage from '../../src/pages/host/HostListingFormPage';
import { makeWorkshop } from './fixtures';

const approvedStudio = {
  id: 's1',
  owner_id: 'u1',
  name: 'Ari Clay Studio',
  bio: 'Clay studio',
  primary_neighborhood: 'Ari',
  teaching_categories: ['Craft'],
  custom_categories: [],
  verification_status: 'approved',
  default_meeting_point: 'Soi Ari 4 North',
  default_meeting_note: 'Green gate',
  default_google_maps_url: 'https://maps.app.goo.gl/ari-clay',
} as unknown as StudioRow;

let container: HTMLDivElement;
let root: Root;
let client: QueryClient;

async function settle() {
  await act(async () => {
    for (let i = 0; i < 6; i += 1) await new Promise((r) => setTimeout(r, 0));
  });
}

async function mount(path: string) {
  await act(async () =>
    root.render(
      createElement(
        QueryClientProvider,
        { client },
        createElement(
          MemoryRouter,
          { initialEntries: [path] },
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
        ),
      ),
    ),
  );
  await settle();
}

function buttonByText(label: string): HTMLButtonElement | undefined {
  return [...container.querySelectorAll('button')].find(
    (b) => b.textContent?.trim() === label,
  );
}

async function click(el: Element | null | undefined) {
  if (!el) throw new Error('Element not found');
  await act(async () => (el as HTMLElement).click());
  await settle();
}

async function type(selector: string, value: string) {
  const el = container.querySelector(selector) as HTMLInputElement;
  await act(async () => {
    Object.getOwnPropertyDescriptor(
      HTMLInputElement.prototype,
      'value',
    )!.set!.call(el, value);
    el.dispatchEvent(new Event('input', { bubbles: true }));
    el.dispatchEvent(new Event('change', { bubbles: true }));
  });
  await settle();
}

function makeListing(over: Partial<Listing> = {}): Listing {
  return makeWorkshop({
    id: 'l1',
    slug: 'clay-a',
    title: 'Clay A',
    tagline: 'Tag A',
    category: 'Craft',
    categories: ['Craft'],
    customCategories: [],
    neighborhood: 'Ari',
    meetingPoint: 'Soi Ari 4 North',
    meetingNote: 'Green gate',
    googleMapsUrl: 'https://maps.app.goo.gl/ari-clay',
    highlights: [],
    hostName: 'Ari Clay Studio',
    price: 0,
    youthPrice: 0,
    youthAllowed: false,
    youthNote: '',
    durationHours: 2,
    maxGroupSize: 8,
    images: [{ url: 'https://img.test/a.jpg', alt: 'A' }],
    about: { intro: 'Clay', steps: [], included: [], goodToKnow: [] },
    reviews: [],
    cancellationPolicy: 'Free cancellation',
    cancellationPolicyCode: 'free_24h',
    level: 'Beginner friendly',
    isHostCreated: true,
    status: 'paused',
    slots: {},
    sessions: [],
    ...over,
  });
}

beforeEach(() => {
  container = document.createElement('div');
  document.body.appendChild(container);
  root = createRoot(container);
  client = createQueryClient();
  Element.prototype.scrollIntoView = vi.fn();
  Element.prototype.scrollTo = vi.fn();

  mocks.fetchMyStudio
    .mockReset()
    .mockResolvedValue({ studio: approvedStudio, error: null });
  mocks.fetchMyListingBySlug.mockReset();
  mocks.createListing
    .mockReset()
    .mockResolvedValue({ listing: makeListing(), error: null });
  mocks.updateListing
    .mockReset()
    .mockResolvedValue({ listing: makeListing(), error: null });
  mocks.showToast.mockReset();
  mocks.track.mockReset();
  mocks.invalidateListing.mockReset();
});

afterEach(() => {
  act(() => root.unmount());
  container.remove();
});

describe('Wizard Duration, Dates & Capacity UI', () => {
  it('supports duration quick pills, stepper down to 30 min, and 1-on-1 capacity stepper', async () => {
    await mount('/host/new?step=duration');

    await click(buttonByText('90 min'));
    expect(container.textContent).toContain('90 min');

    const decreaseDuration = container.querySelector(
      '[aria-label="Decrease duration"]',
    );
    await click(decreaseDuration);
    await click(decreaseDuration);
    expect(container.textContent).toContain('30 min');
    expect((decreaseDuration as HTMLButtonElement).disabled).toBe(true);

    const decreaseCapacity = container.querySelector(
      '[aria-label="Decrease capacity"]',
    );
    for (let i = 0; i < 7; i++) {
      await click(decreaseCapacity);
    }
    expect(
      (container.querySelector('#host-max-guests') as HTMLInputElement).value,
    ).toBe('1');
    expect((decreaseCapacity as HTMLButtonElement).disabled).toBe(true);
  });

  it('adds and removes session start times across calendar dates', async () => {
    await mount('/host/new?step=dates');

    await click(container.querySelector('[aria-label="Next month"]'));
    const calendarDays = [
      ...container.querySelectorAll(
        '[data-wizard-step="dates"] button[aria-pressed]:not([disabled])',
      ),
    ];
    await click(calendarDays[5]);
    await click(buttonByText('Add start time'));
    await click(buttonByText('10:00 AM'));
    await click(buttonByText('Apply times'));
    expect(container.textContent).toContain('10:00 AM');

    await click(calendarDays[6]);
    await click(buttonByText('Add start time'));
    await click(buttonByText('2:00 PM'));
    await click(buttonByText('Apply times'));
    expect(container.textContent).toContain('2:00 PM');

    const removeButtons = [
      ...container.querySelectorAll('button[aria-label^="Remove 14:00 on "]'),
    ];
    await click(removeButtons[0]);
    expect(
      container.querySelector('button[aria-label^="Remove 14:00 on "]'),
    ).toBeNull();
  });

  it('saves scheduled slots on Save & exit', async () => {
    await mount('/host/new');
    await type('#wizard-workshop-title', 'Pottery Sessions');

    await click(container.querySelector('[aria-label="Next month"]'));
    const calendarDays = [
      ...container.querySelectorAll(
        '[data-wizard-step="dates"] button[aria-pressed]:not([disabled])',
      ),
    ];
    await click(calendarDays[4]);
    await click(buttonByText('Add start time'));
    await click(buttonByText('2:00 PM'));
    await click(buttonByText('Apply times'));

    await click(buttonByText('Save & exit'));

    expect(mocks.createListing).toHaveBeenCalledTimes(1);
    const payload = mocks.createListing.mock.calls[0]![0];
    expect(Object.keys(payload.slots).length).toBe(1);
    expect(Object.values(payload.slots)[0]).toEqual(['14:00']);
  });

  it('enforces booked seats capacity floor and protects booked sessions in edit mode', async () => {
    const bookedFutureDate = '2099-05-15';
    const unbookedFutureDate = '2099-05-16';
    mocks.fetchMyListingBySlug.mockResolvedValue({
      listing: makeListing({
        sessions: [
          {
            id: 's-booked',
            listingId: 'l1',
            startsAt: `${bookedFutureDate}T03:00:00.000Z`,
            endsAt: `${bookedFutureDate}T05:00:00.000Z`,
            dateIso: bookedFutureDate,
            startTime: '10:00',
            endTime: '12:00',
            capacity: 8,
            bookedSeats: 3,
            remainingSeats: 5,
            status: 'open',
          },
          {
            id: 's-unbooked',
            listingId: 'l1',
            startsAt: `${unbookedFutureDate}T07:00:00.000Z`,
            endsAt: `${unbookedFutureDate}T09:00:00.000Z`,
            dateIso: unbookedFutureDate,
            startTime: '14:00',
            endTime: '16:00',
            capacity: 8,
            bookedSeats: 0,
            remainingSeats: 8,
            status: 'open',
          },
        ],
      }),
      studio: approvedStudio,
      error: null,
    });

    await mount('/host/clay-a/edit?step=pricing');
    expect(container.textContent).toContain('Min 3 (booked seats) · up to 30');

    await click(buttonByText('Save & exit'));
    expect(mocks.updateListing).toHaveBeenCalledTimes(1);
    expect(mocks.updateListing.mock.calls[0]![1].slots).toMatchObject({
      [bookedFutureDate]: ['10:00'],
    });
  });
});
