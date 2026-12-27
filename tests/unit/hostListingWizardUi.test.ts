// @vitest-environment jsdom
import { createElement, act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { MemoryRouter, Route, Routes, useNavigate } from 'react-router-dom';
import { QueryClientProvider, type QueryClient } from '@tanstack/react-query';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createQueryClient } from '../../src/lib/queryClient';
import type { StudioRow } from '../../src/lib/supabase';
import type { Session, Listing } from '../../shared/types';

(
  globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }
).IS_REACT_ACT_ENVIRONMENT = true;

const mocks = vi.hoisted(() => ({
  fetchMyStudio: vi.fn(),
  updateStudioProfile: vi.fn(),
  saveStudioDefaultLocation: vi.fn(),
  fetchMyListingBySlug: vi.fn(),
  createListing: vi.fn(),
  updateListing: vi.fn(),
  uploadListingAsset: vi.fn(),
  compressListingPhotoToDataUrl: vi.fn(),
  resizeImageToCanvas: vi.fn(),
  decodeSlipQrText: vi.fn(),
  showToast: vi.fn(),
  track: vi.fn(),
  invalidateListing: vi.fn(),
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
  resizeImageToCanvas: mocks.resizeImageToCanvas,
}));
vi.mock('../../src/utils/slipQr', async (orig) => ({
  ...(await orig<typeof import('../../src/utils/slipQr')>()),
  decodeSlipQrText: mocks.decodeSlipQrText,
}));
vi.mock('../../src/store/appStore', () => ({
  useAppStore: () => ({
    profile: { id: 'u1', name: 'Host' },
    showToast: mocks.showToast,
  }),
}));
vi.mock('../../src/store/auth', () => ({
  useAuthSession: () => mocks.auth,
  useAccount: () => mocks.auth,
}));

import HostListingFormPage from '../../src/pages/host/HostListingFormPage';
import { AboutListingSheet } from '../../src/components/listing/AboutListingSheet';
import { crc16 } from '../../src/utils/slipQr';
import { makeWorkshop } from './fixtures';

const unverifiedStudio = {
  id: 's1',
  owner_id: 'u1',
  name: 'Ari Clay Studio',
  bio: 'Clay studio',
  primary_neighborhood: 'Ari',
  teaching_categories: ['Craft'],
  custom_categories: ['Wheel Throwing', 'Hand Building'],
  verification_status: 'unverified',
  default_meeting_point: 'Soi Ari 4 North',
  default_meeting_note: 'Green gate',
  default_google_maps_url: 'https://maps.app.goo.gl/ari-clay',
} as unknown as StudioRow;

const approvedStudio = {
  ...unverifiedStudio,
  verification_status: 'approved',
} as unknown as StudioRow;

const studioWithoutDefaultLocation = {
  ...approvedStudio,
  default_meeting_point: null,
  default_meeting_note: null,
  default_google_maps_url: null,
} as unknown as StudioRow;

let container: HTMLDivElement;
let root: Root;
let client: QueryClient;
let navigateTo: (path: string, state?: unknown) => void;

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
        path: '/host/verify',
        element: createElement('div', null, 'VERIFY STUDIO PAGE'),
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

async function go(path: string, state?: unknown) {
  await act(async () => navigateTo(path, state));
  await settle();
}

function el<T extends Element = HTMLInputElement>(selector: string): T {
  return container.querySelector(selector) as T;
}

async function type(selector: string, value: string) {
  const input = el<HTMLInputElement | HTMLTextAreaElement>(selector);
  const proto =
    input instanceof HTMLTextAreaElement
      ? HTMLTextAreaElement.prototype
      : HTMLInputElement.prototype;
  await act(async () => {
    Object.getOwnPropertyDescriptor(proto, 'value')!.set!.call(input, value);
    input.dispatchEvent(new Event('input', { bubbles: true }));
  });
}

function button(label: string) {
  return [...container.querySelectorAll('button')].find((b) =>
    b.textContent?.trim().includes(label),
  )!;
}

async function press(label: string) {
  const btn = button(label);
  if (!btn) throw new Error(`Button not found: ${label}`);
  await act(async () => btn.click());
  await settle();
}

async function click(target: Element | null | undefined) {
  if (!target) throw new Error('Target element not found');
  await act(async () => (target as HTMLElement).click());
  await settle();
}

function text() {
  return container.textContent ?? '';
}

function stepContainer(step: 1 | 2 | 3) {
  const nav = container.querySelector(
    'nav[aria-label="Workshop wizard steps"]',
  );
  const formBody = nav?.parentElement?.nextElementSibling;
  return formBody?.children[step - 1] as HTMLElement;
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
    highlights: ['All materials included'],
    hostName: 'Ari Clay Studio',
    price: 500,
    youthPrice: 500,
    youthAllowed: false,
    youthNote: 'Adults only (18+)',
    durationHours: 2,
    maxGroupSize: 8,
    images: [{ url: 'https://img.test/a.jpg', alt: 'A' }],
    about: {
      intro: 'Hands-on clay workshop\nBring a friend!',
      steps: [{ title: 'Legacy step', description: 'Legacy desc' }],
      included: ['Legacy included'],
      takeHome: 'Ceramic cup',
      goodToKnow: ['Legacy tip'],
    },
    reviews: [],
    cancellationPolicy: 'Free cancellation',
    cancellationPolicyCode: 'free_24h',
    level: 'Beginner friendly',
    isHostCreated: true,
    status: 'published',
    slots: { '2099-01-10': ['10:00'] },
    sessions: [],
    promptPayQr: { qrImageUrl: 'https://img.test/qr.png' },
    ...over,
  });
}

async function uploadFiles(files: File[]) {
  const input = el<HTMLInputElement>(
    'input[aria-label="Upload workshop photos"]',
  );
  await act(async () => {
    Object.defineProperty(input, 'files', {
      configurable: true,
      value: files,
    });
    input.dispatchEvent(new Event('change', { bubbles: true }));
  });
  await settle();
}

beforeEach(() => {
  container = document.createElement('div');
  document.body.appendChild(container);
  root = createRoot(container);
  client = createQueryClient();
  Element.prototype.scrollIntoView = vi.fn();
  Element.prototype.scrollTo = vi.fn();

  mocks.auth = {
    authLoading: false,
    user: { id: 'u1' },
    dbProfile: null,
    dbStudio: null,
  };
  mocks.fetchMyStudio
    .mockReset()
    .mockResolvedValue({ studio: approvedStudio, error: null });
  mocks.updateStudioProfile
    .mockReset()
    .mockResolvedValue({ studio: approvedStudio, error: null });
  mocks.saveStudioDefaultLocation
    .mockReset()
    .mockResolvedValue({ studio: approvedStudio, error: null });
  mocks.fetchMyListingBySlug.mockReset();
  mocks.createListing.mockReset().mockResolvedValue({
    listing: makeListing({ slug: 'new-slug' }),
    error: null,
  });
  mocks.updateListing
    .mockReset()
    .mockResolvedValue({ listing: makeListing(), error: null });
  mocks.compressListingPhotoToDataUrl
    .mockReset()
    .mockResolvedValue('data:image/jpeg;base64,abc');
  let uploadCounter = 0;
  mocks.uploadListingAsset.mockReset().mockImplementation(async () => {
    uploadCounter += 1;
    return {
      url: `https://cdn.test/photo-${uploadCounter}.jpg`,
      path: `u1/photo-${uploadCounter}.jpg`,
      error: null,
    };
  });
  mocks.resizeImageToCanvas
    .mockReset()
    .mockResolvedValue({ toDataURL: () => 'data:image/png;base64,abc' });
  mocks.decodeSlipQrText.mockReset().mockResolvedValue(null);
  mocks.showToast.mockReset();
  mocks.track.mockReset();
  mocks.invalidateListing.mockReset();
});

afterEach(() => {
  act(() => root.unmount());
  container.remove();
});

describe('3-step wizard shell & navigation', () => {
  it('starts /host/new on Step 1 with empty photos, 0 sessions, ฿0, and legacy fields removed', async () => {
    await mount('/host/new');

    expect(stepContainer(1).hidden).toBe(false);
    expect(stepContainer(2).hidden).toBe(true);
    expect(stepContainer(3).hidden).toBe(true);

    // Removed legacy fields
    expect(container.querySelector('#host-studio-name')).toBeNull();
    expect(container.querySelector('#host-studio-bio')).toBeNull();
    expect(container.querySelector('#host-tagline')).toBeNull();
    expect(text()).not.toContain('Preset Gallery');
    expect(text()).not.toContain('Paste URL');
    expect(text()).not.toContain('What guests should know');
    expect(text()).not.toContain('Allow Youth (8–17)');

    // Empty photos & single Studio category pre-selected
    expect(text()).toContain('0/8');
    expect(text()).toContain('Add photos from camera roll');
    expect(button('Craft').getAttribute('aria-pressed')).toBe('true');

    // Step 2 starts with 0 sessions and ฿0
    expect(text()).toContain('0 sessions across 0 days');
    expect(el('#host-price').value).toBe('0');
  });

  it('opens directly on Step 2 when ?step=2 is provided (1-tap Duplicate flow)', async () => {
    mocks.fetchMyListingBySlug.mockResolvedValue({
      listing: makeListing({
        title: 'Clay A (Copy)',
        status: 'paused',
        slots: {},
        sessions: [],
      }),
      studio: approvedStudio,
      error: null,
    });
    await mount('/host/clay-a-copy/edit?step=2');

    expect(stepContainer(1).hidden).toBe(true);
    expect(stepContainer(2).hidden).toBe(false);
    expect(stepContainer(3).hidden).toBe(true);
    expect(text()).toContain('0 sessions across 0 days');
    expect(text()).toContain('SAVE DRAFT');
    expect(text()).toContain('NEXT');
  });

  it('allows jumping freely between steps while keeping form values mounted', async () => {
    await mount('/host/new');
    await type('#host-workshop-title', 'Pottery Night');
    await press('2. Schedule & Price');
    expect(stepContainer(2).hidden).toBe(false);
    await press('3. Policy & Payment');
    expect(stepContainer(3).hidden).toBe(false);
    expect(text()).toContain('Pottery Night');
    expect(text()).toContain('Free · auto-confirms without PromptPay');

    await press('1. Details');
    expect(stepContainer(1).hidden).toBe(false);
    expect(el('#host-workshop-title').value).toBe('Pottery Night');
  });
});

describe('Step 1: Multi-photo upload, details, kids range, highlights, and Studio location', () => {
  it('uploads up to 8 portrait (4:5) photos, caps >8 selection with a notice, and supports Make cover & Remove', async () => {
    await mount('/host/new');

    const tenFiles = Array.from({ length: 10 }, (_, idx) => {
      return new File(['x'], `photo-${idx + 1}.jpg`, { type: 'image/jpeg' });
    });
    await uploadFiles(tenFiles);

    expect(mocks.compressListingPhotoToDataUrl).toHaveBeenCalledTimes(8);
    expect(mocks.uploadListingAsset).toHaveBeenCalledTimes(8);
    expect(text()).toContain('8/8');
    expect(text()).toContain(
      'You can upload up to 8 photos. Added the first 8.',
    );
    expect(
      container.querySelectorAll('.aspect-\\[4\\/5\\]').length,
    ).toBeGreaterThanOrEqual(8);

    // Make 2nd photo cover, then remove 1st photo
    const makeCoverButtons = [...container.querySelectorAll('button')].filter(
      (b) => b.textContent?.trim() === 'Make cover',
    );
    await click(makeCoverButtons[0]);
    await click(container.querySelector('button[aria-label="Remove photo 1"]'));
    expect(text()).toContain('7/8');
  });

  it('supports Studio custom_categories chips, IG/FB caption line breaks, take-home, kids age range, and highlights', async () => {
    await mount('/host/new');

    await type('#host-workshop-title', 'Wheel Throwing');
    await press('Wheel Throwing');
    expect(el('#host-custom-categories').value).toBe('Wheel Throwing');

    await press('Intermediate');
    await type('#host-description', '✨ Line 1\nLine 2 🎨');
    await type('#host-take-home', 'Two glazed bowls');

    const kidsSwitch = container.querySelector(
      'button[role="switch"][aria-label="Kids workshop"]',
    );
    expect(kidsSwitch?.getAttribute('aria-checked')).toBe('false');
    expect(text()).toContain('Intended for adults · 18+');
    await click(kidsSwitch);
    await type('#host-youth-min-age', '6');
    await type('#host-youth-max-age', '12');

    await press('All materials included');
    await press('Thai & English');

    await press('SAVE DRAFT');
    expect(mocks.createListing).toHaveBeenCalledTimes(1);
    const payload = mocks.createListing.mock.calls[0]![0];
    expect(payload).toMatchObject({
      title: 'Wheel Throwing',
      categories: ['Craft'],
      customCategories: ['Wheel Throwing'],
      level: 'Intermediate',
      youthAllowed: true,
      youthPrice: 0,
      youthNote: 'Ages 6–12',
      highlights: ['All materials included', 'Thai & English'],
      about: {
        intro: '✨ Line 1\nLine 2 🎨',
        takeHome: 'Two glazed bowls',
        steps: [],
        included: [],
        goodToKnow: [],
      },
      images: [],
      status: 'paused',
      slots: {},
    });
  });

  it('uses Studio default location and supports 1-tap Pop-up override', async () => {
    await mount('/host/new');
    expect(text()).toContain('At Studio');
    expect(text()).toContain('Ari Clay Studio · Ari');
    expect(text()).toContain('Soi Ari 4 North');

    await press('Pop-up / different venue');
    await type('#host-google-maps-url', 'https://maps.app.goo.gl/popup');
    await type('#host-arrival-directions', '2nd floor cafe');
    await type('#host-workshop-title', 'Pop-up Craft');

    await press('SAVE DRAFT');
    const payload = mocks.createListing.mock.calls[0]![0];
    expect(payload.googleMapsUrl).toBe('https://maps.app.goo.gl/popup');
    expect(payload.neighborhood).toBe('Ari');
    expect(payload.meetingPoint).toBe('2nd floor cafe');
  });

  it('shows pre-checked Studio default checkbox when Studio has no default location and saves it back on submit', async () => {
    mocks.fetchMyStudio.mockResolvedValue({
      studio: studioWithoutDefaultLocation,
      error: null,
    });
    await mount('/host/new');

    const checkbox = el('#host-save-studio-default');
    expect(checkbox.checked).toBe(true);
    await type('#host-workshop-title', 'First Studio Workshop');
    await type('#host-google-maps-url', 'https://maps.app.goo.gl/first');
    await type('#host-arrival-directions', 'Ring green bell');
    await press('SAVE DRAFT');

    expect(mocks.saveStudioDefaultLocation).toHaveBeenCalledExactlyOnceWith(
      'u1',
      {
        googleMapsUrl: 'https://maps.app.goo.gl/first',
        meetingNote: 'Ring green bell',
        loadedGoogleMapsUrl:
          studioWithoutDefaultLocation.default_google_maps_url,
      },
    );
    expect(mocks.updateStudioProfile).not.toHaveBeenCalled();
  });
});

describe('Step 2 & Step 3: Verification lock, free vs paid, one-way lifecycle, and auto-jump validation', () => {
  it('locks price at ฿0 for unverified/pending/rejected Studios and handles "Save draft & verify Studio"', async () => {
    mocks.fetchMyStudio.mockResolvedValue({
      studio: { ...unverifiedStudio, verification_status: 'pending' },
      error: null,
    });
    await mount('/host/new');
    await press('2. Schedule & Price');

    expect(el('#host-price').disabled).toBe(true);
    expect(el('#host-price').value).toBe('0');
    expect(text()).toContain('pending review');

    // Empty title navigates directly to /host/verify without saving draft
    await press('Save draft & verify Studio');
    expect(mocks.createListing).not.toHaveBeenCalled();
    expect(text()).toContain('VERIFY STUDIO PAGE');

    // With title filled, saves ฿0 Draft first then navigates to /host/verify
    await go('/host/new');
    await type('#host-workshop-title', 'Draft Before Verify');
    await press('2. Schedule & Price');
    await press('Save draft & verify Studio');
    expect(mocks.createListing).toHaveBeenCalledTimes(1);
    expect(mocks.createListing.mock.calls[0]![0]).toMatchObject({
      title: 'Draft Before Verify',
      price: 0,
      status: 'paused',
    });
    expect(text()).toContain('VERIFY STUDIO PAGE');
  });

  it('uses "Save & verify Studio" and preserves published status when editing a published Free workshop for an unapproved Studio', async () => {
    mocks.fetchMyListingBySlug.mockResolvedValue({
      listing: makeListing({
        status: 'published',
        price: 0,
        promptPayQr: undefined,
      }),
      studio: { ...unverifiedStudio, verification_status: 'pending' },
      error: null,
    });

    await mount('/host/clay-a/edit?step=2');
    expect(el('#host-price').disabled).toBe(true);
    expect(text()).toContain('Save & verify Studio');
    expect(text()).not.toContain('Save draft & verify Studio');

    await press('Save & verify Studio');
    expect(mocks.updateListing).toHaveBeenCalledTimes(1);
    expect(mocks.updateListing.mock.calls[0]![1]).toMatchObject({
      price: 0,
      status: 'published',
    });
    expect(text()).toContain('VERIFY STUDIO PAGE');
  });

  it('jumps to the first step with errors on Publish and preserves legacy about lists on edit', async () => {
    mocks.fetchMyListingBySlug.mockResolvedValue({
      listing: makeListing({
        status: 'paused',
        images: [],
        slots: {},
        sessions: [],
      }),
      studio: approvedStudio,
      error: null,
    });

    await mount('/host/clay-a/edit?step=3');
    expect(stepContainer(3).hidden).toBe(false);

    // Step 3 Publish fails because Step 1 has 0 photos and Step 2 has 0 sessions -> jumps to Step 1
    await press('PUBLISH WORKSHOP');
    expect(stepContainer(1).hidden).toBe(false);
    expect(text()).toContain('Add at least 1 photo.');
    expect(mocks.updateListing).not.toHaveBeenCalled();

    // Save Draft preserves legacy about.steps/included/goodToKnow
    await press('SAVE DRAFT');
    expect(mocks.updateListing).toHaveBeenCalledTimes(1);
    expect(mocks.updateListing.mock.calls[0]![1].about).toEqual({
      intro: 'Hands-on clay workshop\nBring a friend!',
      steps: [{ title: 'Legacy step', description: 'Legacy desc' }],
      included: ['Legacy included'],
      takeHome: 'Ceramic cup',
      goodToKnow: ['Legacy tip'],
    });
  });

  it('keeps Published listings one-way with SAVE CHANGES only (no Save draft button)', async () => {
    mocks.fetchMyListingBySlug.mockResolvedValue({
      listing: makeListing({ status: 'published' }),
      studio: approvedStudio,
      error: null,
    });
    await mount('/host/clay-a/edit');

    expect(text()).toContain('Published');
    expect(text()).toContain('SAVE CHANGES');
    expect(text()).not.toContain('SAVE DRAFT');
    expect(text()).not.toContain('Paused');
  });
});

describe('AboutListingSheet empty section guards', () => {
  it('hides empty steps, included, takeHome, and goodToKnow headings while keeping intro line breaks', async () => {
    const listing = makeListing({
      about: {
        intro: 'Line 1\nLine 2',
        steps: [],
        included: [],
        takeHome: undefined,
        goodToKnow: [],
      },
    });

    await act(async () => {
      root.render(
        createElement(AboutListingSheet, {
          open: true,
          listing,
          onClose: vi.fn(),
        }),
      );
    });

    expect(text()).toContain('Line 1\nLine 2');
    expect(text()).not.toContain('What will I do?');
    expect(text()).not.toContain("What's included?");
    expect(text()).not.toContain('What will I take home?');
    expect(text()).not.toContain('Good to know');
  });
});

describe('Package pricing options & Step 3 Non-refundable policy card', () => {
  it('lets an approved Studio create 2+ package options including a 2-seat Buddy Pack and syncs listings.price to min(option.price)', async () => {
    await mount('/host/new');
    const file = new File(['x'], 'cover.jpg', { type: 'image/jpeg' });
    await uploadFiles([file]);
    await type('#host-workshop-title', 'Custom Perfume Lab');
    await type('#host-description', 'Blend your signature scent.');

    await press('2. Schedule & Price');
    await press('10:00');
    await press('Add');
    await press('Package options');

    await type('#host-package-name-0', '30 ml Perfume');
    await type('#host-package-price-0', '1290');
    await type('#host-package-description-0', 'Take home 1 bottle');

    await press('Add package option');
    await type('#host-package-name-1', 'Buddy Pack (2 people)');
    await type('#host-package-price-1', '2400');
    await click(
      container.querySelector(
        'button[aria-label="Increase seats for option 2"]',
      ),
    );
    expect(text()).toContain('From ฿1,290');

    await press('3. Policy & Payment');
    expect(text()).toContain('Non-refundable');
    expect(text()).toContain(
      'Any cancellation or reschedule must be arranged directly',
    );
    expect(text()).not.toContain('24h Free Cancellation');
    expect(text()).not.toContain('48-hour Reschedule');
    expect(text()).toContain('2 package options');
    expect(text()).toContain('From ฿1,290');

    // Paid package options require a PromptPay QR on Publish
    await press('PUBLISH WORKSHOP');
    expect(text()).toContain('Upload a Static PromptPay QR');
    expect(mocks.createListing).not.toHaveBeenCalled();

    // Save draft succeeds with min(option.price) and pricingOptions
    await press('SAVE DRAFT');
    expect(mocks.createListing).toHaveBeenCalledTimes(1);
    const payload = mocks.createListing.mock.calls[0]![0];
    expect(payload.price).toBe(1290);
    expect(payload.cancellationPolicy).toBe('non_refundable');
    expect(payload.pricingOptions).toHaveLength(2);
    expect(payload.pricingOptions[0]).toMatchObject({
      name: '30 ml Perfume',
      price: 1290,
      seatsPerUnit: 1,
      description: 'Take home 1 bottle',
    });
    expect(payload.pricingOptions[1]).toMatchObject({
      name: 'Buddy Pack (2 people)',
      price: 2400,
      seatsPerUnit: 2,
    });
  });

  it('locks package option prices at ฿0 for unverified Studios and resets paid package tiers on "Save draft & verify Studio"', async () => {
    mocks.fetchMyListingBySlug.mockResolvedValue({
      listing: makeListing({
        status: 'paused',
        price: 1290,
        pricingOptions: [
          { id: 'solo', name: '30 ml', price: 1290, seatsPerUnit: 1 },
        ],
        promptPayQr: undefined,
      }),
      studio: unverifiedStudio,
      error: null,
    });

    await mount('/host/clay-a/edit?step=2');
    expect(el('#host-package-price-0').disabled).toBe(true);
    expect(el('#host-package-price-0').value).toBe('1290');
    expect(text()).toContain('Set all Free (฿0)');

    await press('Save draft & verify Studio');
    expect(mocks.updateListing).toHaveBeenCalledTimes(1);
    expect(mocks.updateListing.mock.calls[0]![1]).toMatchObject({
      price: 0,
      status: 'paused',
      pricingOptions: [
        { id: 'solo', name: '30 ml', price: 0, seatsPerUnit: 1 },
      ],
    });
    expect(text()).toContain('VERIFY STUDIO PAGE');
  });

  it('preserves legacy free_24h and reschedule_48h policies on edit and allows switching to Non-refundable', async () => {
    mocks.fetchMyListingBySlug.mockResolvedValue({
      listing: makeListing({
        cancellationPolicy:
          'Non-refundable. Reschedule by contacting the host at least 48 hours before session start.',
        cancellationPolicyCode: 'reschedule_48h',
      }),
      studio: approvedStudio,
      error: null,
    });

    await mount('/host/clay-a/edit?step=3');
    expect(text()).toContain('No refund · Reschedule ≥48h');
    expect(text()).toContain('Legacy');
    expect(text()).toContain('Switch to Non-refundable');

    await press('Switch to Non-refundable');
    expect(text()).not.toContain('Legacy');
    expect(text()).toContain('Policy: Non-refundable');

    await press('SAVE CHANGES');
    expect(mocks.updateListing).toHaveBeenCalledTimes(1);
    expect(mocks.updateListing.mock.calls[0]![1].cancellationPolicy).toBe(
      'non_refundable',
    );
  });
});

describe('Confirming a different PromptPay QR on a Published Paid Listing', () => {
  const tlv = (id: string, value: string) =>
    `${id}${String(value.length).padStart(2, '0')}${value}`;

  function phonePayload(phone: string) {
    const body = `${tlv('00', '01')}${tlv('29', `${tlv('00', 'A000000677010111')}${tlv('01', `0066${phone.slice(1)}`)}`)}${tlv('58', 'TH')}6304`;
    return `${body}${crc16(body)}`;
  }

  const savedQr = {
    qrImageUrl: 'https://img.test/qr.png',
    accountName: 'Ari Clay',
    promptPayTarget: { type: 'phone' as const, target: '0812345678' },
    promptPayId: '0812345678',
  };

  const dialog = () => container.querySelector('[role="dialog"]');

  async function edit(over: Partial<Listing> = {}) {
    mocks.fetchMyListingBySlug.mockResolvedValue({
      listing: makeListing({ promptPayQr: savedQr, ...over }),
      studio: approvedStudio,
      error: null,
    });
    await mount('/host/clay-a/edit?step=3');
  }

  async function uploadQr(payload: string | null) {
    mocks.decodeSlipQrText.mockResolvedValue(payload);
    const input = el('input[aria-label="Upload PromptPay QR image"]');
    await act(async () => {
      Object.defineProperty(input, 'files', {
        configurable: true,
        value: [new File(['qr'], 'qr.png', { type: 'image/png' })],
      });
      input.dispatchEvent(new Event('change', { bubbles: true }));
    });
    await settle();
  }

  const previewSrc = () =>
    el<HTMLImageElement>(
      'img[alt="Uploaded PromptPay QR preview"]',
    ).getAttribute('src');

  it('refuses on the field a new time that passed under the dialog', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date('2099-01-05T02:00:00.000Z'));
    try {
      await edit({
        slots: { '2099-01-05': ['10:00'], '2099-01-09': ['10:00'] },
      });
      await uploadQr(phonePayload('0898765432'));
      await press('SAVE CHANGES');
      vi.setSystemTime(new Date('2099-01-05T04:00:00.000Z'));
      await press('CONFIRM AND SAVE');

      expect(dialog()).toBeNull();
      expect(mocks.updateListing).not.toHaveBeenCalled();
      expect(stepContainer(2).textContent).toContain(
        '10:00 today has already passed. Remove it to save.',
      );
      expect(stepContainer(2).hidden).toBe(false);
    } finally {
      vi.useRealTimers();
    }
  });

  it('shows both accounts masked and saves nothing until the Host answers', async () => {
    await edit();
    await uploadQr(phonePayload('0898765432'));
    await press('SAVE CHANGES');

    const shown = dialog()!.textContent;
    expect(shown).toContain('This QR pays phone 081…678');
    expect(shown).toContain('This QR pays phone 089…432');
    expect(shown).toContain(
      "New Guests will pay this account. Existing Bookings don't change.",
    );
    expect(shown).not.toContain('0812345678');
    expect(shown).not.toContain('0898765432');
    expect(mocks.updateListing).not.toHaveBeenCalled();
  });

  it('saves nothing on Cancel and keeps the new QR in the form', async () => {
    await edit();
    await uploadQr(phonePayload('0898765432'));
    const uploaded = previewSrc();
    await press('SAVE CHANGES');
    await press('CANCEL');

    expect(dialog()).toBeNull();
    expect(mocks.updateListing).not.toHaveBeenCalled();
    expect(previewSrc()).toBe(uploaded);
    expect(button('SAVE CHANGES').disabled).toBe(false);
  });

  it('saves all changes once on Confirm, even on a double tap', async () => {
    await edit();
    await type('#host-workshop-title', 'Clay B');
    await uploadQr(phonePayload('0898765432'));
    await press('SAVE CHANGES');
    const confirm = button('CONFIRM AND SAVE');
    await act(async () => {
      confirm.click();
      confirm.click();
    });
    await settle();

    expect(mocks.updateListing).toHaveBeenCalledTimes(1);
    expect(mocks.updateListing.mock.calls[0]![1]).toMatchObject({
      title: 'Clay B',
      status: 'published',
      promptPayQr: {
        qrImageUrl: 'https://cdn.test/photo-1.jpg',
        promptPayTarget: { type: 'phone', target: '0898765432' },
      },
    });
    expect(text()).toContain('HOST HOME');
  });

  it('asks again for the same account uploaded as a new image', async () => {
    await edit();
    await uploadQr(phonePayload('0812345678'));
    await press('SAVE CHANGES');
    expect(dialog()).not.toBeNull();
  });

  it('says when an account could not be read', async () => {
    await edit({ promptPayQr: { qrImageUrl: 'https://img.test/qr.png' } });
    await uploadQr(null);
    await press('SAVE CHANGES');

    const unread =
      'The account could not be read. You will need to review Bookings paid to it.';
    expect(dialog()!.textContent!.split(unread)).toHaveLength(3);
  });

  it('keeps focus inside and closes on Escape without saving', async () => {
    await edit();
    await uploadQr(phonePayload('0898765432'));
    await press('SAVE CHANGES');
    const key = (name: string, shiftKey = false) =>
      act(async () => {
        document.activeElement!.dispatchEvent(
          new KeyboardEvent('keydown', {
            key: name,
            shiftKey,
            bubbles: true,
            cancelable: true,
          }),
        );
      });

    expect(document.activeElement).toBe(button('CANCEL'));
    await key('Tab');
    expect(document.activeElement).toBe(button('CONFIRM AND SAVE'));
    await key('Tab', true);
    expect(document.activeElement).toBe(button('CANCEL'));
    await key('Escape');
    expect(dialog()).toBeNull();
    expect(mocks.updateListing).not.toHaveBeenCalled();
  });

  it.each([
    ['an account-name edit', {}, 'SAVE CHANGES', false],
    ['a Draft save', { status: 'paused' }, 'SAVE DRAFT', true],
    ['a first publish', { status: 'paused' }, 'PUBLISH WORKSHOP', true],
    ['no QR before', { promptPayQr: undefined }, 'SAVE CHANGES', true],
  ] as const)('does not ask for %s', async (_case, over, save, replace) => {
    await edit(over);
    if (replace) await uploadQr(phonePayload('0898765432'));
    else await type('#workshop-promptpay-qr-account-name', 'New Name');
    await press(save);

    expect(dialog()).toBeNull();
    expect(mocks.updateListing).toHaveBeenCalledTimes(1);
  });

  it('does not ask for a Free Listing', async () => {
    await edit({ price: 0, youthPrice: 0, promptPayQr: undefined });
    await press('SAVE CHANGES');

    expect(dialog()).toBeNull();
    expect(mocks.updateListing).toHaveBeenCalledTimes(1);
  });
});

describe('the capacity minimum and the booked Seats of past Sessions', () => {
  const past = {
    id: 'ss1',
    startsAt: '2020-01-10T03:00:00.000Z',
    dateIso: '2020-01-10',
    startTime: '10:00',
    status: 'open',
    bookedSeats: 4,
  } as Session;
  const upcoming = {
    id: 'ss2',
    startsAt: '2099-01-10T03:00:00.000Z',
    dateIso: '2099-01-10',
    startTime: '10:00',
    status: 'open',
    bookedSeats: 3,
  } as Session;

  const openWith = async (
    status: 'published' | 'paused',
    sessions: Session[],
  ) => {
    mocks.fetchMyListingBySlug.mockResolvedValue({
      listing: makeListing({ status, maxGroupSize: 4, slots: {}, sessions }),
      studio: approvedStudio,
      error: null,
    });
    await mount('/host/clay-a/edit?step=2');
  };
  const decrease = () =>
    el<HTMLButtonElement>('button[aria-label="Decrease capacity"]');

  it('has no minimum on a Published Listing with only past Sessions', async () => {
    await openWith('published', [past]);
    expect(decrease().disabled).toBe(false);
    expect(text()).not.toContain('(booked seats)');
  });

  it('follows the upcoming Session of a Published Listing', async () => {
    await openWith('published', [past, upcoming]);
    expect(text()).toContain('Min 3 (booked seats)');
  });

  it('counts every Session of a Draft, as its save does', async () => {
    await openWith('paused', [past]);
    expect(decrease().disabled).toBe(true);
    expect(text()).toContain('Min 4 (booked seats)');
  });

  it('shows a past date as locked and sends the Sessions it loaded', async () => {
    await openWith('published', [past, { ...upcoming, bookedSeats: 0 }]);
    expect(text()).toContain('2 sessions across 2 days (1 past)');
    expect(text()).toContain(', past session, locked');
    expect(
      container.querySelector('button[aria-label^="Remove 10:00 on Fri 10"]'),
    ).toBeNull();
    expect(
      container.querySelectorAll('button[aria-label^="Clear all sessions on"]'),
    ).toHaveLength(1);
    mocks.updateListing.mockResolvedValue({ listing: null, error: 'stop' });
    await press('SAVE CHANGES');
    expect(mocks.updateListing.mock.calls[0]![1].loadedSessions).toEqual([
      { id: 'ss1', startsAt: past.startsAt },
      { id: 'ss2', startsAt: upcoming.startsAt },
    ]);
  });
});
