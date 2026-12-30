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
  fetchMyListingBySlug: vi.fn(),
  createListing: vi.fn(),
  updateListing: vi.fn(),
  uploadListingAsset: vi.fn(),
  showToast: vi.fn(),
  auth: {} as Record<string, unknown>,
}));

vi.mock('../../src/services/analytics', () => ({ track: vi.fn() }));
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
  uploadListingAsset: mocks.uploadListingAsset,
}));
vi.mock('../../src/utils/imageResize', async (orig) => ({
  ...(await orig<typeof import('../../src/utils/imageResize')>()),
  compressListingPhotoToDataUrl: async () => 'data:image/jpeg;base64,abc',
  resizeImageToCanvas: async () => ({
    toDataURL: () => 'data:image/png;base64,abc',
  }),
}));
vi.mock('../../src/utils/slipQr', async (orig) => ({
  ...(await orig<typeof import('../../src/utils/slipQr')>()),
  decodeSlipQrText: async () => null,
}));
vi.mock('../../src/store/appStore', () => ({
  useAppStore: () => ({
    profile: { id: 'u1' },
    showToast: mocks.showToast,
  }),
}));
vi.mock('../../src/store/auth', () => ({
  useAuthSession: () => mocks.auth,
  useAccount: () => mocks.auth,
}));

import HostListingFormPage from '../../src/pages/host/HostListingFormPage';
import { makeWorkshop } from './fixtures';

const WAIT = 'Wait for the upload to finish';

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

function makeListing(over: Partial<Listing> = {}): Listing {
  return makeWorkshop({
    id: 'l1',
    slug: 'a',
    title: 'Clay A',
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

function Nav() {
  navigateTo = useNavigate();
  return null;
}

async function settle() {
  await act(async () => {
    for (let i = 0; i < 6; i += 1) await new Promise((r) => setTimeout(r, 0));
  });
}

async function mount(path: string) {
  const page = createElement(HostListingFormPage);
  await act(async () =>
    root.render(
      createElement(
        QueryClientProvider,
        { client },
        createElement(
          MemoryRouter,
          { initialEntries: [path] },
          createElement(Nav),
          createElement(
            Routes,
            null,
            createElement(Route, { path: '/host/new', element: page }),
            createElement(Route, { path: '/host/:slug/edit', element: page }),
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

async function edit(
  over: Partial<Listing> = {},
  step: string = 'preview',
  as: StudioRow = studio,
) {
  mocks.fetchMyListingBySlug.mockResolvedValue({
    listing: makeListing(over),
    studio: as,
    error: null,
  });
  await mount(`/host/a/edit?step=${step}`);
}

const button = (label: string) =>
  [...container.querySelectorAll('button')].find(
    (b) => b.textContent?.trim() === label,
  )!;

async function click(el: Element) {
  await act(async () => (el as HTMLElement).click());
  await settle();
}

const press = (label: string) => click(button(label));

async function type(selector: string, value: string) {
  const el = container.querySelector<HTMLInputElement>(selector)!;
  await act(async () => {
    Object.getOwnPropertyDescriptor(
      HTMLInputElement.prototype,
      'value',
    )!.set!.call(el, value);
    el.dispatchEvent(new Event('input', { bubbles: true }));
  });
}

type UploadResult = { url: string | null; error: string | null };

function delayUploads() {
  const pending: ((result: UploadResult) => void)[] = [];
  mocks.uploadListingAsset.mockImplementation(
    () => new Promise<UploadResult>((resolve) => pending.push(resolve)),
  );
  const end = async (result: UploadResult) => {
    await act(async () => pending.shift()!(result));
    await settle();
  };
  return {
    succeed: (url = 'https://img.test/new.png') => end({ url, error: null }),
    fail: () => end({ url: null, error: 'Storage is down' }),
  };
}

function chooseNow(label: string, count = 1) {
  const input = container.querySelector<HTMLInputElement>(
    `input[aria-label="${label}"]`,
  )!;
  Object.defineProperty(input, 'files', {
    configurable: true,
    value: Array.from(
      { length: count },
      (_, i) => new File(['x'], `p${i}.png`, { type: 'image/png' }),
    ),
  });
  input.dispatchEvent(new Event('change', { bubbles: true }));
}

async function choose(label: string, count = 1) {
  await act(async () => chooseNow(label, count));
  await settle();
}

const chooseQr = () => choose('Upload PromptPay QR image');
const choosePhotos = (count = 1) => choose('Upload workshop photos', count);

const waiting = () => container.textContent!.includes(WAIT);
const dialog = () => container.querySelector('[role="dialog"]');
const qrPreview = () =>
  container.querySelector('img[alt="Uploaded PromptPay QR preview"]');
const preview = () => qrPreview()?.getAttribute('src');

function delaySave() {
  let resolve: (result: unknown) => void = () => {};
  mocks.updateListing.mockImplementation(
    () => new Promise((r) => (resolve = r)),
  );
  return async (error: string | null = null) => {
    await act(async () =>
      resolve({
        listing: error ? null : makeListing({ slug: 'x' }),
        error,
      }),
    );
    await settle();
  };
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
  mocks.fetchMyStudio.mockReset().mockResolvedValue({ studio, error: null });
  mocks.fetchMyListingBySlug.mockReset();
  const saved = { listing: makeListing({ slug: 'x' }), error: null };
  mocks.createListing.mockReset().mockResolvedValue(saved);
  mocks.updateListing.mockReset().mockResolvedValue(saved);
  mocks.uploadListingAsset.mockReset();
  mocks.showToast.mockReset();
});

afterEach(() => {
  act(() => root.unmount());
  container.remove();
});

describe('Listing form: saving while a QR uploads', () => {
  it('blocks Save changes until the QR finishes, then saves the new QR', async () => {
    const upload = delayUploads();
    await edit();
    await chooseQr();

    expect(button('Save changes').disabled).toBe(true);
    expect(waiting()).toBe(true);

    await upload.succeed();
    expect(waiting()).toBe(false);
    expect(mocks.updateListing).not.toHaveBeenCalled();
    await press('Save changes');
    await press('CONFIRM AND SAVE');
    expect(mocks.updateListing.mock.calls[0]![1].promptPayQr).toMatchObject({
      qrImageUrl: 'https://img.test/new.png',
    });
  });

  it('lets the Host save again after a failed upload', async () => {
    const upload = delayUploads();
    await edit();
    await chooseQr();
    await upload.fail();

    expect(waiting()).toBe(false);
    await press('Save changes');
    expect(mocks.updateListing).toHaveBeenCalledTimes(1);
  });

  it('blocks in the submit handler an upload that starts while the form validates', async () => {
    delayUploads();
    await edit();
    await act(async () => {
      button('Save changes').click();
      chooseNow('Upload PromptPay QR image');
    });
    await settle();

    expect(mocks.updateListing).not.toHaveBeenCalled();
    expect(dialog()).toBeNull();
    expect(waiting()).toBe(true);
  });

  it('keeps the new QR and the block when the price is retyped mid-upload', async () => {
    const upload = delayUploads();
    await edit();
    await chooseQr();
    await type('#host-price', '');
    expect(container.textContent).toContain('Free · auto-confirms');
    expect(button('Save changes').disabled).toBe(true);

    await upload.succeed();
    expect(button('Save changes').disabled).toBe(false);
    expect(qrPreview()!.closest('[hidden]')).not.toBeNull();
    await type('#host-price', '600');
    expect(preview()).toBe('https://img.test/new.png');
  });

  it('leaves no QR in a saved Free Listing when the upload ends late', async () => {
    const upload = delayUploads();
    await edit();
    await chooseQr();
    await type('#host-price', '0');
    await upload.succeed();
    await press('Save changes');
    expect(mocks.updateListing.mock.calls[0]![1].promptPayQr).toBeFalsy();
  });

  it('causes no error when the upload ends after the Host left', async () => {
    const error = vi.spyOn(console, 'error').mockImplementation(() => {});
    const upload = delayUploads();
    await edit();
    await chooseQr();
    await act(async () => navigateTo('/host'));
    await upload.succeed();

    expect(container.textContent).toBe('HOST HOME');
    expect(error).not.toHaveBeenCalled();
    error.mockRestore();
  });

  it('blocks Save & exit and Publish workshop on a new Listing', async () => {
    const upload = delayUploads();
    await mount('/host/new?step=preview');
    await type('#host-price', '500');
    await chooseQr();

    expect(button('Save & exit').disabled).toBe(true);
    expect(button('Publish workshop').disabled).toBe(true);
    await upload.succeed();
    expect(button('Save & exit').disabled).toBe(false);
    expect(button('Publish workshop').disabled).toBe(false);
  });
});

describe('Listing form: saving while photos upload', () => {
  it('blocks until every photo ends, also when one fails', async () => {
    const upload = delayUploads();
    await edit({}, 'preview');
    await choosePhotos(2);

    expect(button('Save changes').disabled).toBe(true);
    await upload.fail();
    expect(button('Save changes').disabled).toBe(true);
    expect(waiting()).toBe(true);
    await upload.succeed('https://img.test/photo.jpg');
    expect(waiting()).toBe(false);
    await press('Save changes');
    expect(mocks.updateListing.mock.calls[0]![1].images).toHaveLength(4);
  });

  it('blocks until the photo and the QR have both ended', async () => {
    const upload = delayUploads();
    await edit();
    await choosePhotos();
    await chooseQr();
    await upload.succeed('https://img.test/photo.jpg');
    expect(button('Save changes').disabled).toBe(true);
    await upload.fail();
    expect(button('Save changes').disabled).toBe(false);
  });

  it('lets the Host save a draft after a failed photo upload', async () => {
    const upload = delayUploads();
    await mount('/host/new');
    await type('#wizard-workshop-title', 'Clay');
    await choosePhotos();
    expect(button('Save & exit').disabled).toBe(true);
    await upload.fail();
    await press('Save & exit');
    expect(mocks.createListing).toHaveBeenCalledTimes(1);
  });
});

describe('Listing form: Save & verify during an upload', () => {
  it.each([
    ['published', 'Save & verify Studio'],
    ['paused', 'Save draft & verify Studio'],
  ] as const)('is blocked on a %s Listing', async (status, label) => {
    const upload = delayUploads();
    await edit({ status, price: 500 }, 'pricing', unverified);
    await choosePhotos();
    expect(button(label).disabled).toBe(true);
    await upload.succeed();
    expect(button(label).disabled).toBe(false);
  });
});

describe('Listing form: the QR confirmation dialog', () => {
  async function open() {
    const upload = delayUploads();
    await edit();
    await chooseQr();
    await upload.succeed();
    await press('Save changes');
  }
  const waitOutShield = () =>
    act(() => new Promise<void>((r) => setTimeout(r, 450)));

  it('disables Back during the confirmed save', async () => {
    delaySave();
    await open();
    expect(button('Back').disabled).toBe(false);
    await press('CONFIRM AND SAVE');
    expect(button('Back').disabled).toBe(true);
  });

  it('returns focus to Save changes after Cancel', async () => {
    await open();
    await press('CANCEL');
    expect(document.activeElement).toBe(button('Save changes'));
  });

  it('returns focus to Save changes after Escape', async () => {
    await open();
    await act(async () => {
      window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
    });
    expect(dialog()).toBeNull();
    expect(document.activeElement).toBe(button('Save changes'));
  });

  it('covers itself so the second tap of a double tap does nothing', async () => {
    await open();
    const shield = () => dialog()!.querySelector('[data-testid="tap-shield"]');
    expect(dialog()!.lastElementChild).toBe(shield());
    await click(shield()!);
    expect(dialog()).not.toBeNull();
    expect(mocks.updateListing).not.toHaveBeenCalled();

    await waitOutShield();
    expect(shield()).toBeNull();
  });
});

describe('Listing form: QR files while a save runs', () => {
  it('refuses a QR file that arrives during the save, and says so', async () => {
    delayUploads();
    const endSave = delaySave();
    await edit();
    await press('Save changes');
    await choose('Upload PromptPay QR image');

    expect(mocks.uploadListingAsset).not.toHaveBeenCalled();
    expect(waiting()).toBe(false);
    expect(container.textContent).toContain(
      'Your workshop is saving. Choose the file again after the save.',
    );
    await endSave();
    expect(mocks.showToast.mock.calls).toEqual([
      ['Workshop changes published. The new file was not added.'],
    ]);
  });

  it('clears the QR error when the price is cleared', async () => {
    const upload = delayUploads();
    await edit();
    await chooseQr();
    await upload.succeed();
    await press('Remove');
    await press('Save changes');
    expect(container.textContent).toContain('Upload a Static PromptPay QR');

    await type('#host-price', '');
    expect(container.textContent).not.toContain('Upload a Static PromptPay QR');
  });
});

describe('Step 1.4: Photos & video', () => {
  it('shows empty state with example photos and disables Continue until 3 photos are uploaded', async () => {
    const upload = delayUploads();
    await mount('/host/new?step=photos');

    const step = container.querySelector('[data-wizard-step="photos"]')!;
    expect(step.textContent).toContain('Add photos & video');
    expect(step.textContent).toContain('Add at least 3 photos (8 recommended)');
    expect(
      step.querySelectorAll('img[src*="images/wizard/example-"]'),
    ).toHaveLength(2);
    expect(button('Continue').disabled).toBe(true);

    await choosePhotos(2);
    await upload.succeed('https://img.test/p1.jpg');
    await upload.succeed('https://img.test/p2.jpg');

    expect(step.textContent).toContain('Your photos');
    expect(step.textContent).toContain('2/8');
    expect(step.textContent).toContain('Add at least 3 photos to continue');
    expect(button('Continue').disabled).toBe(true);

    await choosePhotos(1);
    await upload.succeed('https://img.test/p3.jpg');

    expect(step.textContent).toContain('3/8');
    expect(step.textContent).not.toContain('Add at least 3 photos to continue');
    expect(button('Continue').disabled).toBe(false);
  });

  it('reorders Cover when Make cover is clicked and shows wizard video input', async () => {
    await edit({}, 'photos');

    const step = container.querySelector('[data-wizard-step="photos"]')!;
    const photoImgs = () =>
      [...step.querySelectorAll('img')].map((img) => img.getAttribute('src'));

    expect(photoImgs()).toEqual(['a.jpg', 'b.jpg', 'c.jpg']);
    expect(step.textContent).toContain('Cover');
    expect(step.textContent).toContain('Video link (optional)');

    const makeCoverButtons = [...step.querySelectorAll('button')].filter(
      (b) => b.textContent?.trim() === 'Make cover',
    );
    expect(makeCoverButtons).toHaveLength(2);

    await click(makeCoverButtons[0]!);
    expect(photoImgs()).toEqual(['b.jpg', 'a.jpg', 'c.jpg']);
  });
});
