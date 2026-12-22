// @vitest-environment jsdom
import { act, createElement } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { QueryClientProvider, type QueryClient } from '@tanstack/react-query';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createQueryClient } from '../../src/lib/queryClient';
import type { StudioRow } from '../../src/lib/supabase';
import type { Listing } from '../../src/types';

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
}));

vi.mock('../../src/services/analytics', () => ({ track: mocks.track }));
vi.mock('../../src/services/listingPrefetch', () => ({
  invalidateListingCache: mocks.invalidateListing,
}));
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
  useAppStore: () => ({
    profile: { id: 'u1', name: 'Host' },
    showToast: mocks.showToast,
    refreshPublicListings: mocks.refreshPublicListings,
  }),
}));
vi.mock('../../src/store/auth', () => ({
  useAuthSession: () => ({ authLoading: false, user: { id: 'u1' } }),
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

function buttonIncluding(label: string): HTMLButtonElement | undefined {
  return [...container.querySelectorAll('button')].find((b) =>
    b.textContent?.trim().includes(label),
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
  mocks.refreshPublicListings.mockReset().mockResolvedValue(undefined);
  mocks.track.mockReset();
  mocks.invalidateListing.mockReset();
});

afterEach(() => {
  act(() => root.unmount());
  container.remove();
});

describe('Step 2 Schedule Builder UI (#196)', () => {
  it('supports 30-min (0.5h) to 8h duration stepper and 1-on-1 seat capacity', async () => {
    await mount('/host/new?step=2');

    // Quick 2.5 hrs pill
    await click(buttonByText('2.5 hrs'));
    expect(buttonByText('2.5 hrs')?.getAttribute('aria-pressed')).toBe('true');

    // Custom duration down to 0.5h (30 mins)
    const decreaseDuration = container.querySelector(
      '[aria-label="Decrease duration"]',
    );
    for (let i = 0; i < 4; i++) {
      await click(decreaseDuration);
    }
    expect(container.textContent).toContain('30 mins');
    expect((decreaseDuration as HTMLButtonElement).disabled).toBe(true);

    // Custom duration input up to 6.5h
    await type('#host-custom-duration', '6.5');
    expect(container.textContent).toContain('6.5 hrs');

    // Reduce capacity from 8 down to 1 (1-on-1 private class)
    const decreaseCapacity = container.querySelector(
      '[aria-label="Decrease capacity"]',
    );
    for (let i = 0; i < 7; i++) {
      await click(decreaseCapacity);
    }
    expect(container.textContent).toContain(
      '1-on-1 private class (1–30 seats)',
    );
    expect((decreaseCapacity as HTMLButtonElement).disabled).toBe(true);
  });

  it('batch-applies multiple round times across multiple selected dates in Fixed Dates tab', async () => {
    await mount('/host/new?step=2');

    // Navigate to next month so all days are guaranteed enabled
    await click(container.querySelector('[aria-label="Next month"]'));
    const calendarDays = [
      ...container
        .querySelector('[aria-label="Month calendar"]')!
        .querySelectorAll('button:not([disabled])'),
    ];
    await click(calendarDays[5]);
    await click(calendarDays[6]);
    expect(container.textContent).toContain('2 dates selected');

    await click(buttonByText('10:00'));
    await click(buttonByText('14:00'));
    await click(buttonIncluding('Apply 2 rounds to 2 dates'));

    expect(container.textContent).toContain('4 sessions across 2 days');

    // Custom HH:mm time on a single selected date, then remove individual round & clear date
    await click(calendarDays[7]);
    await type('input[aria-label="Custom start time"]', '11:30');
    await click(buttonByText('Add'));
    await click(buttonIncluding('Apply 3 rounds to 1 date'));
    expect(container.textContent).toContain('7 sessions across 3 days');
    expect(container.textContent).toContain('11:30');

    const removeButtons = [
      ...container.querySelectorAll('button[aria-label^="Remove 11:30 on "]'),
    ];
    await click(removeButtons[0]);
    expect(container.textContent).toContain('6 sessions across 3 days');
  });

  it('generates Weekly schedule sessions and persists scheduleConfig on save', async () => {
    await mount('/host/new');
    await type('#host-workshop-title', 'Weekly Pottery');
    await click(buttonIncluding('2. Schedule & Price'));

    await click(buttonByText('Weekly'));
    await click(buttonByText('Sat'));
    await click(buttonByText('Sun'));
    await click(buttonByText('14:00'));
    await click(buttonByText('Next 2 weeks'));

    expect(container.textContent).toContain('across');
    await click(buttonByText('SAVE DRAFT'));

    expect(mocks.createListing).toHaveBeenCalledTimes(1);
    const payload = mocks.createListing.mock.calls[0]![0];
    expect(payload.scheduleConfig).toMatchObject({
      mode: 'weekly',
      daysOfWeek: [0, 6],
      times: ['14:00'],
      windowPreset: '2w',
      capacity: 8,
    });
    expect(Object.keys(payload.slots).length).toBeGreaterThanOrEqual(2);
  });

  it('generates Monthly schedule sessions for Day of month and Nth weekday', async () => {
    await mount('/host/new?step=2');
    await click(buttonByText('Monthly'));

    // Day of month: 15th + 10:00 + 3 months
    await type('#monthly-day-of-month', '15');
    await click(buttonByText('10:00'));
    expect(container.textContent).toContain('sessions across');

    // Switch to Nth weekday: 1st Saturday
    await click(buttonByText('Nth weekday'));
    await click(buttonByText('1st'));
    await click(buttonByText('Sat'));
    await click(buttonByText('6 months'));
    expect(container.textContent).toContain('sessions across');
  });

  it('restores saved scheduleConfig in edit mode and protects booked sessions when switching tabs', async () => {
    const bookedFutureDate = '2099-05-15';
    const unbookedFutureDate = '2099-05-16';
    mocks.fetchMyListingBySlug.mockResolvedValue({
      listing: makeListing({
        scheduleConfig: {
          mode: 'monthly',
          monthlyKind: 'day_of_month',
          dayOfMonth: 15,
          times: ['10:00'],
          monthsAhead: 3,
        },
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

    await mount('/host/clay-a/edit?step=2');

    // Monthly tab restored
    expect(buttonByText('Monthly')?.getAttribute('aria-selected')).toBe('true');
    expect(
      (container.querySelector('#monthly-day-of-month') as HTMLInputElement)
        .value,
    ).toBe('15');
    // Booked seats floor enforced
    expect(container.textContent).toContain('Min 3 (booked seats) · up to 30');
    expect(container.textContent).toContain('1 round has booked seats');

    // Switching to Weekly preserves booked round (2099-05-15 10:00) while dropping unbooked Fixed/old rounds
    await click(buttonByText('Weekly'));
    expect(container.textContent).toContain('15 May 2099');
    expect(container.textContent).not.toContain('16 May 2099');

    await click(buttonByText('SAVE DRAFT'));
    expect(mocks.updateListing).toHaveBeenCalledTimes(1);
    expect(mocks.updateListing.mock.calls[0]![1].slots).toMatchObject({
      [bookedFutureDate]: ['10:00'],
    });
  });
});
