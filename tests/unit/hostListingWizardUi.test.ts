// @vitest-environment jsdom
import { createElement, act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { MemoryRouter, Route, Routes, useNavigate } from 'react-router-dom';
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
  submitHostApplication: vi.fn(),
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
  hosts: [
    {
      id: 'owner',
      name: 'Pannika Triamudomkul',
      bio: 'Founder & lead ceramicist',
      photoUrl: '',
      isOwner: true,
    },
    {
      id: 'host-2',
      name: 'Somchai Clay',
      bio: 'Co-host',
      photoUrl: '',
      isOwner: false,
    },
  ],
} as unknown as StudioRow;

const approvedStudio = {
  ...unverifiedStudio,
  verification_status: 'approved',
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
        path: '/listings/:slug',
        element: createElement('div', null, 'LIVE LISTING PAGE'),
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

function el<T extends Element = HTMLInputElement>(selector: string): T {
  return container.querySelector(selector) as T;
}

function stepPanel(stepId: string): HTMLElement {
  return el<HTMLElement>(`[data-wizard-step="${stepId}"]`);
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
  return [...container.querySelectorAll('button')].find(
    (b) => b.textContent?.trim() === label,
  )!;
}

function buttonIncluding(label: string) {
  return [...container.querySelectorAll('button')].find((b) =>
    b.textContent?.trim().includes(label),
  )!;
}

async function press(label: string) {
  const btn = button(label) ?? buttonIncluding(label);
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
    images: [
      { url: 'https://img.test/a.jpg', alt: 'A' },
      { url: 'https://img.test/b.jpg', alt: 'B' },
      { url: 'https://img.test/c.jpg', alt: 'C' },
    ],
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
    getUserId: () => 'u1',
    dbProfile: null,
    dbStudio: null,
  };
  mocks.fetchMyStudio
    .mockReset()
    .mockResolvedValue({ studio: approvedStudio, error: null });
  mocks.submitHostApplication
    .mockReset()
    .mockResolvedValue({ studio: unverifiedStudio, error: null });
  mocks.updateStudioProfile
    .mockReset()
    .mockResolvedValue({ studio: approvedStudio, error: null });
  mocks.saveStudioDefaultLocation
    .mockReset()
    .mockResolvedValue({ studio: approvedStudio, error: null });
  mocks.fetchMyListingBySlug.mockReset();
  mocks.createListing.mockReset().mockResolvedValue({
    listing: makeListing({ slug: 'new-slug', title: 'Pottery Night' }),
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

describe('14-step wizard shell, entry & progression', () => {
  it('starts a returning host with Studio on Step 04 (about), skipping Phase 01', async () => {
    await mount('/host/new');

    expect(stepPanel('categories').hidden).toBe(true);
    expect(stepPanel('about').hidden).toBe(false);
    expect(text()).toContain('Create workshop');
    expect(text()).toContain('Save & exit');
    expect(text()).toContain('1. Info');
    expect(text()).toContain('2. Schedule');
    expect(text()).toContain('3. Pricing');
    expect(button('Cancel')).toBeDefined();
    expect(button('Continue').disabled).toBe(true);
    expect(el('#host-price').value).toBe('0');
  });

  it('shows Complete studio profile gate for a new host without Studio and transitions into Step 1.1 on Continue', async () => {
    const savedStudio = {
      ...approvedStudio,
      name: 'Pannika Ceramics',
      bio: 'Sunlit clay studio in Talat Noi.',
      default_meeting_point: 'Red building, Talat Noi, Bangkok',
      teaching_categories: ['Craft'],
      hosts: [
        {
          id: 'owner',
          name: 'Pannika',
          bio: 'Ceramic artist',
          isOwner: true,
        },
      ],
    } as unknown as StudioRow;
    mocks.fetchMyStudio.mockResolvedValue({ studio: null, error: null });
    mocks.submitHostApplication.mockResolvedValue({
      studio: savedStudio,
      isUpdate: false,
      notification: { sent: false, mode: 'skipped' },
      error: null,
    });
    await mount('/host/new');

    expect(text()).toContain(
      'Let’s complete your studio profile before creating a workshop',
    );
    expect(button('Continue').disabled).toBe(true);

    await type(
      'input[placeholder="e.g. Happy Clay Studio"]',
      'Pannika Ceramics',
    );
    await type(
      'textarea[placeholder="Share your Bangkok studio story, teaching approach, and neighborhood landmarks."]',
      'Sunlit clay studio in Talat Noi.',
    );
    await press('Arts & Crafts');
    expect(button('Continue').disabled).toBe(false);

    await press('Continue');
    expect(mocks.submitHostApplication).toHaveBeenCalledTimes(1);
    expect(stepPanel('about').hidden).toBe(false);
    expect(el('#wizard-meeting-point').value).toBe(
      'Red building, Talat Noi, Bangkok',
    );
  });

  it('maps legacy ?step=2 to dates and ?step=3 to pricing on edit', async () => {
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
    expect(stepPanel('dates').hidden).toBe(false);
    expect(stepPanel('about').hidden).toBe(true);

    await act(async () => navigateTo('/host/clay-a-copy/edit?step=3'));
    await settle();
    expect(stepPanel('pricing').hidden).toBe(false);
    expect(text()).toContain('Free during beta');
  });
});

describe('Phase 02 & Phase 03 step interactions', () => {
  it('uploads up to 8 photos on Step 06 and supports Make cover & Remove', async () => {
    await mount('/host/new?step=photos');
    expect(stepPanel('photos').hidden).toBe(false);

    const tenFiles = Array.from(
      { length: 10 },
      (_, idx) =>
        new File(['x'], `photo-${idx + 1}.jpg`, { type: 'image/jpeg' }),
    );
    await uploadFiles(tenFiles);

    expect(mocks.compressListingPhotoToDataUrl).toHaveBeenCalledTimes(8);
    expect(mocks.uploadListingAsset).toHaveBeenCalledTimes(8);
    expect(text()).toContain('8/8');
  });

  it('triggers the device picker from Add photos and shows the photo grid', async () => {
    await mount('/host/new?step=photos');
    const openPicker = vi.spyOn(
      el<HTMLInputElement>('input[aria-label="Upload workshop photos"]'),
      'click',
    );
    await press('Add photos');
    expect(openPicker).toHaveBeenCalledTimes(1);

    const files = (count: number) =>
      Array.from(
        { length: count },
        (_, idx) => new File(['x'], `${idx}.jpg`, { type: 'image/jpeg' }),
      );
    await uploadFiles(files(4));
    expect(text()).toContain('4/8');
    expect(text()).toContain('Cover');
    expect(text()).toContain('Make cover');

    await uploadFiles(files(6));
    expect(text()).toContain('8/8');
  });

  it('shows upload progress, notices and errors inline on Step 1.4', async () => {
    await mount('/host/new?step=photos');
    const pending = Promise.withResolvers<{ url: null; error: string }>();
    mocks.uploadListingAsset.mockReturnValueOnce(pending.promise);

    await uploadFiles(
      Array.from(
        { length: 9 },
        (_, idx) => new File(['x'], `${idx}.jpg`, { type: 'image/jpeg' }),
      ),
    );
    expect(text()).toContain('Uploading 8 photos...');
    expect(text()).toContain('You can upload up to 8 photos.');

    await act(async () =>
      pending.resolve({
        url: null,
        error: 'Failed to upload photo to storage.',
      }),
    );
    await settle();
    expect(container.querySelector('[role="alert"]')?.textContent).toBe(
      'Failed to upload photo to storage.',
    );
  });

  it('supports Per guest / Private group pricing, optional discounts, and Preview Edit jumps', async () => {
    await mount('/host/new?step=pricing');
    expect(stepPanel('pricing').hidden).toBe(false);
    expect(text()).toContain('Free during beta');

    await type('#host-price', '2200');
    await press('Private group');
    expect(text()).toContain('Price per private group');
    await press('Per guest');
    expect(text()).toContain('Price per guest');

    await press('Continue');
    expect(stepPanel('discounts').hidden).toBe(false);
    await type('#host-early-bird', '10');
    await type('#host-duo-price', '4000');
    expect(text()).toContain('10% off');

    await press('Continue');
    expect(stepPanel('payment').hidden).toBe(false);
    const qrInput = el('input[aria-label="Upload PromptPay QR image"]');
    await act(async () => {
      Object.defineProperty(qrInput, 'files', {
        configurable: true,
        value: [new File(['qr'], 'qr.png', { type: 'image/png' })],
      });
      qrInput.dispatchEvent(new Event('change', { bubbles: true }));
    });
    await settle();
    await press('Preview');
    expect(stepPanel('preview').hidden).toBe(false);
    expect(text()).toContain('Preview your workshop');
    expect(text()).toContain('Duo ฿4,000');
    expect(text()).toContain('Early bird 10% off');

    await click(container.querySelector('button[aria-label="Edit Pricing"]'));
    expect(stepPanel('pricing').hidden).toBe(false);
  });

  it('transitions to Step 14 celebration screen on publishing a new free workshop', async () => {
    mocks.createListing.mockResolvedValue({
      listing: makeListing({
        slug: 'ceramic-bowl',
        title: 'Ceramic Bowl',
        price: 0,
        status: 'published',
      }),
      error: null,
    });
    await mount('/host/new');
    await type('#wizard-workshop-title', 'Ceramic Bowl');
    await type('#wizard-workshop-description', 'Make your own bowl.');
    await press('Continue');

    // Step 1.2 Hosts -> Step 1.3 Meeting point -> Step 1.4 Photos
    expect(stepPanel('hosts').hidden).toBe(false);
    await press('Continue');
    expect(stepPanel('meeting_point').hidden).toBe(false);
    await press('Continue');
    expect(stepPanel('photos').hidden).toBe(false);
    await uploadFiles([
      new File(['x'], 'cover.jpg', { type: 'image/jpeg' }),
      new File(['y'], 'photo-2.jpg', { type: 'image/jpeg' }),
      new File(['z'], 'photo-3.jpg', { type: 'image/jpeg' }),
    ]);
    await press('Continue');
    await press('Continue');
    await press('Continue');
    await press('Continue');

    // Step 10 Dates: add a future slot on the calendar
    const nextMonthBtn = container.querySelector(
      'button[aria-label="Next month"]',
    );
    await click(nextMonthBtn);
    const dayBtns = [
      ...container.querySelectorAll(
        '[data-wizard-step="dates"] button[aria-pressed]',
      ),
    ].filter((b) => !(b as HTMLButtonElement).disabled);
    await click(dayBtns[0]);
    await press('Add start time');
    await press('Apply times');
    await press('Continue');

    // Step 11 Pricing (free ฿0) -> Step 12 Discounts -> Step 13 Payment -> Step 14 Preview
    await press('Continue');
    await press('Continue');
    await press('Preview');
    expect(stepPanel('preview').hidden).toBe(false);

    await press('Publish workshop');
    expect(mocks.createListing).toHaveBeenCalledTimes(1);
    expect(text()).toContain('Your workshop is live!');
    expect(text()).toContain('Share with your community');
    expect(text()).toContain('Copy workshop link');

    await press('View live workshop');
    expect(text()).toContain('LIVE LISTING PAGE');
  });

  it('preserves legacy reschedule_48h policy on edit and allows switching to Non-refundable', async () => {
    mocks.fetchMyListingBySlug.mockResolvedValue({
      listing: makeListing({
        cancellationPolicy:
          'Non-refundable. Reschedule by contacting the host at least 48 hours before session start.',
        cancellationPolicyCode: 'reschedule_48h',
      }),
      studio: approvedStudio,
      error: null,
    });

    await mount('/host/clay-a/edit?step=preview');
    expect(text()).toContain('No refund · Reschedule ≥48h');
    expect(text()).toContain('Legacy');

    await press('Switch to Non-refundable');
    expect(text()).not.toContain('Switch to Non-refundable');

    await press('Save changes');
    expect(mocks.updateListing).toHaveBeenCalledTimes(1);
    expect(mocks.updateListing.mock.calls[0]![1].cancellationPolicy).toBe(
      'non_refundable',
    );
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
    await mount('/host/clay-a/edit?step=preview');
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

  it('asks to confirm when replacing the PromptPay QR on a published paid listing', async () => {
    await edit();
    await uploadQr(phonePayload('0898765432'));
    await press('Save changes');
    expect(dialog()).not.toBeNull();
    expect(mocks.updateListing).not.toHaveBeenCalled();

    await press('CONFIRM AND SAVE');
    expect(mocks.updateListing).toHaveBeenCalledTimes(1);
    expect(mocks.updateListing.mock.calls[0]![1].promptPayQr).toMatchObject({
      qrImageUrl: 'https://cdn.test/photo-1.jpg',
    });
  });

  it('does not save when Cancel is clicked on the QR change modal', async () => {
    await edit();
    await uploadQr(phonePayload('0898765432'));
    await press('Save changes');
    expect(dialog()).not.toBeNull();

    await press('CANCEL');
    expect(dialog()).toBeNull();
    expect(mocks.updateListing).not.toHaveBeenCalled();
  });
});

describe("Step 1.2: Who's hosting & Add host sheet", () => {
  it('defaults to the owner host, supports multi-select checkboxes, and disables Continue when none selected', async () => {
    await mount('/host/new?step=hosts');
    expect(stepPanel('hosts').hidden).toBe(false);

    const checkboxes = () => [
      ...stepPanel('hosts').querySelectorAll<HTMLInputElement>(
        'input[type="checkbox"]',
      ),
    ];
    expect(checkboxes()).toHaveLength(2);
    expect(checkboxes()[0]!.checked).toBe(true);
    expect(checkboxes()[1]!.checked).toBe(false);
    expect(text()).toContain('Pannika Triamudomkul (Owner)');
    expect(text()).toContain('Somchai Clay');
    expect(button('Continue').disabled).toBe(false);

    // Multi-select second host
    await click(checkboxes()[1]);
    expect(checkboxes()[0]!.checked).toBe(true);
    expect(checkboxes()[1]!.checked).toBe(true);

    // Deselect both -> Continue becomes disabled
    await click(checkboxes()[0]);
    await click(checkboxes()[1]);
    expect(checkboxes()[0]!.checked).toBe(false);
    expect(checkboxes()[1]!.checked).toBe(false);
    expect(button('Continue').disabled).toBe(true);

    // Re-select one -> Continue re-enables
    await click(checkboxes()[1]);
    expect(button('Continue').disabled).toBe(false);
  });

  it('opens AddHostSheet, persists a new host via updateStudioProfile, and auto-selects it', async () => {
    mocks.updateStudioProfile.mockImplementation(
      async (_ownerId: string, input: { hosts?: unknown[] }) => ({
        studio: {
          ...approvedStudio,
          hosts: input.hosts ?? [],
        },
        error: null,
      }),
    );

    await mount('/host/new?step=hosts');
    await press('Add host');

    const sheet = el('[role="dialog"]');
    expect(sheet).not.toBeNull();
    expect(sheet.textContent).toContain('Add host');

    const submitBtn = [...sheet.querySelectorAll('button')].find(
      (b) => b.textContent?.trim() === 'Add host',
    )!;
    expect(submitBtn.disabled).toBe(true);

    await type('#add-host-name', 'Nadia Potter');
    await type('#add-host-bio', 'Glaze specialist');
    expect(submitBtn.disabled).toBe(false);

    await click(submitBtn);
    expect(mocks.updateStudioProfile).toHaveBeenCalledTimes(1);
    expect(container.querySelector('[role="dialog"]')).toBeNull();

    const checkboxes = [
      ...stepPanel('hosts').querySelectorAll<HTMLInputElement>(
        'input[type="checkbox"]',
      ),
    ];
    expect(checkboxes).toHaveLength(3);
    expect(text()).toContain('Nadia Potter');
    expect(checkboxes[2]!.checked).toBe(true);
  });
});
