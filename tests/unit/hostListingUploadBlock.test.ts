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
  updateStudioProfile: vi.fn(),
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
    images: [{ url: 'a.jpg', alt: 'A' }],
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
  step = 3,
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

// Every upload waits until the test ends it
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
  it('blocks Save Changes on every step, then saves the new QR', async () => {
    const upload = delayUploads();
    await edit();
    await chooseQr();

    expect(button('SAVE CHANGES').disabled).toBe(true);
    expect(waiting()).toBe(true);
    await click(container.querySelector('[aria-label="Previous step"]')!);
    expect(button('SAVE CHANGES').disabled).toBe(true);
    expect(waiting()).toBe(true);

    await upload.succeed();
    expect(waiting()).toBe(false);
    expect(mocks.updateListing).not.toHaveBeenCalled();
    await press('SAVE CHANGES');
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
    await press('SAVE CHANGES');
    expect(mocks.updateListing).toHaveBeenCalledTimes(1);
  });

  it('blocks in the submit handler an upload that starts while the form validates', async () => {
    delayUploads();
    await edit();
    await act(async () => {
      button('SAVE CHANGES').click();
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
    expect(button('SAVE CHANGES').disabled).toBe(true);

    await upload.succeed();
    expect(button('SAVE CHANGES').disabled).toBe(false);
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
    await press('SAVE CHANGES');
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

  it('blocks Save Draft and Publish on a new Listing', async () => {
    const upload = delayUploads();
    await mount('/host/new?step=3');
    await type('#host-price', '500');
    await chooseQr();

    expect(button('SAVE DRAFT').disabled).toBe(true);
    expect(button('PUBLISH WORKSHOP').disabled).toBe(true);
    await upload.succeed();
    expect(button('SAVE DRAFT').disabled).toBe(false);
    expect(button('PUBLISH WORKSHOP').disabled).toBe(false);
  });
});

describe('Listing form: saving while photos upload', () => {
  it('blocks until every photo ends, also when one fails', async () => {
    const upload = delayUploads();
    await edit({}, 1);
    await choosePhotos(2);

    expect(button('SAVE CHANGES').disabled).toBe(true);
    await upload.fail();
    expect(button('SAVE CHANGES').disabled).toBe(true);
    expect(waiting()).toBe(true);
    await upload.succeed('https://img.test/photo.jpg');
    expect(waiting()).toBe(false);
    await press('SAVE CHANGES');
    expect(mocks.updateListing.mock.calls[0]![1].images).toHaveLength(2);
  });

  it('blocks until the photo and the QR have both ended', async () => {
    const upload = delayUploads();
    await edit();
    await choosePhotos();
    await chooseQr();
    await upload.succeed('https://img.test/photo.jpg');
    expect(button('SAVE CHANGES').disabled).toBe(true);
    await upload.fail();
    expect(button('SAVE CHANGES').disabled).toBe(false);
  });

  it('lets the Host save a draft after a failed photo upload', async () => {
    const upload = delayUploads();
    await mount('/host/new');
    await type('#host-workshop-title', 'Clay');
    await choosePhotos();
    expect(button('SAVE DRAFT').disabled).toBe(true);
    await upload.fail();
    await press('SAVE DRAFT');
    expect(mocks.createListing).toHaveBeenCalledTimes(1);
  });
});

describe('Listing form: Save & verify during an upload', () => {
  it.each([
    ['published', 'Save & verify Studio'],
    ['paused', 'Save draft & verify Studio'],
  ] as const)('is blocked on a %s Listing', async (status, label) => {
    const upload = delayUploads();
    await edit({ status, price: 0 }, 2, unverified);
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
    // A click does not focus the button here, as with a disabled button in a browser
    await press('SAVE CHANGES');
  }
  const waitOutShield = () =>
    act(() => new Promise<void>((r) => setTimeout(r, 450)));

  // The confirmed save does not go through the form, so its own submit flag is off
  it('disables Back during the confirmed save', async () => {
    delaySave();
    await open();
    expect(labelled('Back to Host Studio').disabled).toBe(false);
    await press('CONFIRM AND SAVE');
    expect(labelled('Back to Host Studio').disabled).toBe(true);
  });

  it('returns focus to Save Changes after Cancel', async () => {
    await open();
    await press('CANCEL');
    expect(document.activeElement).toBe(button('SAVE CHANGES'));
  });

  it('returns focus to Save Changes after Escape', async () => {
    await open();
    await act(async () => {
      window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
    });
    expect(dialog()).toBeNull();
    expect(document.activeElement).toBe(button('SAVE CHANGES'));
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

// The save waits until the test ends it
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

const labelled = (label: string) =>
  container.querySelector<HTMLButtonElement>(`[aria-label="${label}"]`)!;

describe('Listing form: files while a save runs', () => {
  const twoPhotos = {
    images: [
      { url: 'a.jpg', alt: 'A' },
      { url: 'b.jpg', alt: 'B' },
    ],
  };
  const controls = () => [
    button('Replace QR'),
    button('Remove'),
    button('Make cover'),
    button('Add more'),
    labelled('Remove photo 1'),
  ];

  it('disables every QR and photo control until the save ends', async () => {
    const endSave = delaySave();
    await edit(twoPhotos);
    await press('SAVE CHANGES');
    expect(controls().map((b) => b.disabled)).toEqual(Array(5).fill(true));

    await endSave('Network is down');
    expect(controls().map((b) => b.disabled)).toEqual(Array(5).fill(false));
  });

  it.each(['Upload PromptPay QR image', 'Upload workshop photos'])(
    'refuses a file from "%s" that arrives during the save, and says so',
    async (label) => {
      delayUploads();
      const endSave = delaySave();
      await edit(twoPhotos);
      await press('SAVE CHANGES');
      await choose(label);

      expect(mocks.uploadListingAsset).not.toHaveBeenCalled();
      expect(waiting()).toBe(false);
      expect(container.textContent).toContain(
        'Your workshop is saving. Choose the file again after the save.',
      );
      await endSave();
      expect(mocks.showToast.mock.calls).toEqual([
        ['Workshop changes published. The new file was not added.'],
      ]);
    },
  );

  it('keeps a file refused on the next Listing out of the first toast', async () => {
    delayUploads();
    const endSave = delaySave();
    mocks.fetchMyListingBySlug.mockImplementation(async (slug: string) => ({
      listing: makeListing({ slug, id: slug }),
      studio,
      error: null,
    }));
    await mount('/host/a/edit?step=3');
    await press('SAVE CHANGES');
    await act(async () => navigateTo('/host/b/edit?step=3'));
    await settle();
    await choosePhotos();
    await endSave();

    expect(mocks.showToast.mock.calls).toEqual([['Clay A was saved']]);
    // The next Listing still says it, under its own uploader
    expect(container.textContent).toContain(
      'Your workshop is saving. Choose the file again after the save.',
    );
  });

  it('does not report a refused file after a later save', async () => {
    delayUploads();
    const endSave = delaySave();
    await edit(twoPhotos);
    await press('SAVE CHANGES');
    await choose('Upload workshop photos');
    await endSave('Network is down');
    await press('SAVE CHANGES');
    await endSave();
    expect(mocks.showToast.mock.calls).toEqual([
      ['Workshop changes published'],
    ]);
  });
});

describe('Listing form: an upload that starts while the QR dialog is open', () => {
  it('closes the dialog, so the values from before the file cannot be saved', async () => {
    const upload = delayUploads();
    await edit();
    await chooseQr();
    await upload.succeed();
    await press('SAVE CHANGES');
    const confirm = button('CONFIRM AND SAVE');
    await choosePhotos();

    expect(dialog()).toBeNull();
    await click(confirm);
    expect(waiting()).toBe(true);
    await upload.succeed('https://img.test/photo.jpg');
    expect(mocks.updateListing).not.toHaveBeenCalled();
  });
});

const ACCOUNT_NAME = '#workshop-promptpay-qr-account-name';

const accountName = () =>
  container.querySelector<HTMLInputElement>(ACCOUNT_NAME)!.value;

describe('Listing form: edits made while an upload runs', () => {
  const threePhotos = {
    images: ['a', 'b', 'c'].map((name) => ({ url: `${name}.jpg`, alt: name })),
  };
  const savedInput = () => mocks.updateListing.mock.calls[0]![1];

  it.each([
    ['a first QR', { qrImageUrl: '' }],
    ['a replacement QR', { qrImageUrl: 'https://img.test/old.png' }],
  ])('keeps the account name typed during %s upload', async (_, qr) => {
    const upload = delayUploads();
    await edit({ status: 'paused', promptPayQr: qr });
    await chooseQr();
    await type(ACCOUNT_NAME, 'Panisara');
    await upload.succeed();

    expect(accountName()).toBe('Panisara');
    await press('SAVE DRAFT');
    expect(savedInput().promptPayQr).toMatchObject({
      qrImageUrl: 'https://img.test/new.png',
      accountName: 'Panisara',
    });
  });

  it('keeps a removed photo removed and the new cover first', async () => {
    const upload = delayUploads();
    await edit(threePhotos, 1);
    await choosePhotos();
    await click(labelled('Remove photo 1'));
    // b and c are left: make c the cover
    await press('Make cover');
    await upload.succeed('https://img.test/photo.jpg');

    await press('SAVE CHANGES');
    expect(savedInput().images.map((i: { url: string }) => i.url)).toEqual([
      'c.jpg',
      'b.jpg',
      'https://img.test/photo.jpg',
    ]);
  });

  it.each([
    ['a QR', chooseQr],
    ['a photo', () => choosePhotos()],
  ])(
    'drops %s upload that ends after a move to another Listing',
    async (_, start) => {
      const upload = delayUploads();
      const listings: Record<string, Listing> = {
        a: makeListing(),
        b: makeListing({
          id: 'l2',
          slug: 'b',
          title: 'Clay B',
          images: [{ url: 'b.jpg', alt: 'B' }],
          promptPayQr: { qrImageUrl: 'https://img.test/b.png' },
        }),
      };
      mocks.fetchMyListingBySlug.mockImplementation(async (slug: string) => ({
        listing: listings[slug],
        studio,
        error: null,
      }));
      await mount('/host/a/edit?step=3');
      await start();
      await act(async () => navigateTo('/host/b/edit?step=3'));
      await settle();

      expect(button('SAVE CHANGES').disabled).toBe(false);
      await upload.succeed();
      expect(preview()).toBe('https://img.test/b.png');
      await press('SAVE CHANGES');
      expect(mocks.updateListing.mock.calls[0]![0]).toBe('l2');
      expect(savedInput().images).toEqual(listings.b!.images);
      expect(savedInput().promptPayQr).toEqual(listings.b!.promptPayQr);
    },
  );

  it('still shows a QR failure after a blank price is entered again', async () => {
    const upload = delayUploads();
    await edit();
    await chooseQr();
    await type('#host-price', '');
    await upload.fail();
    await type('#host-price', '600');

    // hostErrorText shows an unknown storage error as this
    const alert = container.querySelector('[data-field-error]')!;
    expect(alert.textContent).toContain('Something went wrong');
    expect(alert.closest('[hidden]')).toBeNull();
  });
});

describe('Listing form: a QR error when the Listing stops being paid', () => {
  const mode = (label: string) => press(label);
  const step3Error = () =>
    container.querySelector('[aria-label="Step 3 has errors"]');

  async function failToSaveWithoutQr(prepare = async () => {}) {
    const upload = delayUploads();
    await edit();
    await prepare();
    await chooseQr();
    await upload.succeed();
    await press('Remove');
    await press('SAVE CHANGES');
    expect(step3Error()).not.toBeNull();
  }

  const expectNoError = () => {
    expect(step3Error()).toBeNull();
    expect(container.textContent).not.toContain('highlighted field');
  };

  it('clears it when the price is cleared', async () => {
    await failToSaveWithoutQr();
    await type('#host-price', '');
    expectNoError();
  });

  it('clears it when free packages replace a paid single price', async () => {
    await failToSaveWithoutQr(async () => {
      await mode('Package options');
      await type('#host-package-price-0', '0');
      await mode('Single price');
    });
    await mode('Package options');
    expectNoError();
  });
});
