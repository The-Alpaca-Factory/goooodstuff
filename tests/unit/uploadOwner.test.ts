// @vitest-environment jsdom
import { createElement, act, type ReactElement } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

(
  globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }
).IS_REACT_ACT_ENVIRONMENT = true;

// The session is shared between tabs, so another tab can change it during a wait
const mocks = vi.hoisted(() => ({
  userId: 'a' as string | null,
  uploads: [] as string[],
  onUpload: null as (() => void) | null,
  from: vi.fn(),
  rpc: vi.fn(),
  compressPhoto: vi.fn(),
  resizeQr: vi.fn(),
  compressSlip: vi.fn(),
}));

vi.mock('../../src/lib/supabase', async (importOriginal) => {
  const client = {
    auth: {
      getSession: async () => ({
        data: {
          session: mocks.userId ? { user: { id: mocks.userId } } : null,
        },
        error: null,
      }),
    },
    storage: {
      from: () => ({
        upload: async (path: string) => {
          mocks.uploads.push(path);
          mocks.onUpload?.();
          return { error: null };
        },
        getPublicUrl: (path: string) => ({
          data: { publicUrl: `https://x/object/public/${path}` },
        }),
      }),
    },
    from: mocks.from,
    rpc: mocks.rpc,
  };
  return {
    ...(await importOriginal<object>()),
    supabase: client,
    getSupabase: async () => client,
  };
});
vi.mock('../../src/store/auth', () => ({
  useAuthSession: () => ({
    user: mocks.userId ? { id: mocks.userId } : null,
    getUserId: () => mocks.userId,
  }),
}));
vi.mock('../../src/utils/imageResize', async (importOriginal) => ({
  ...(await importOriginal<object>()),
  compressListingPhotoToDataUrl: mocks.compressPhoto,
  resizeImageToCanvas: mocks.resizeQr,
}));
vi.mock('../../src/utils/slipQr', () => ({
  decodeSlipQrText: async () => null,
}));
vi.mock('../../src/utils/transferSlipImage', () => ({
  compressSlipImage: mocks.compressSlip,
}));

import { SlipCheckPanel } from '../../src/components/booking/SlipCheckPanel';
import { CoverPhotoPicker } from '../../src/components/host/CoverPhotoPicker';
import { PromptPayQrUploader } from '../../src/components/host/PromptPayQrUploader';
import { createSupabaseBookingActions } from '../../src/services/bookingActions';
import {
  createListingWithSessions,
  updateListingWithSessions,
  type HostListingInput,
} from '../../src/services/hostListingsService';
import { fail, ok, recordingClient } from './fakes/recordingClient';

const DATA_URL = 'data:image/png;base64,AQID';
const photo = (name: string) => new File(['x'], name, { type: 'image/png' });

function deferred<T>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((done) => {
    resolve = done;
  });
  return { promise, resolve };
}

let container: HTMLDivElement;
let root: Root;

const settle = () =>
  act(async () => {
    await new Promise((resolve) => setTimeout(resolve, 0));
  });

async function render(element: ReactElement) {
  await act(async () =>
    root.render(
      createElement(
        QueryClientProvider,
        { client: new QueryClient() },
        element,
      ),
    ),
  );
}

async function pick(...files: File[]) {
  const input = container.querySelector(
    'input[type="file"]',
  ) as HTMLInputElement;
  Object.defineProperty(input, 'files', { configurable: true, value: files });
  await act(async () => {
    input.dispatchEvent(new Event('change', { bubbles: true }));
  });
  await settle();
}

beforeEach(() => {
  mocks.userId = 'a';
  mocks.uploads.length = 0;
  mocks.onUpload = null;
  mocks.from.mockReset();
  mocks.rpc.mockReset().mockResolvedValue({ data: null, error: null });
  mocks.compressPhoto.mockReset().mockResolvedValue(DATA_URL);
  mocks.resizeQr.mockReset().mockResolvedValue({ toDataURL: () => DATA_URL });
  mocks.compressSlip.mockReset().mockResolvedValue({
    blob: new Blob(['x'], { type: 'image/png' }),
    filename: 'slip.png',
  });
  container = document.createElement('div');
  document.body.append(container);
  root = createRoot(container);
});

afterEach(() => {
  act(() => root.unmount());
  container.remove();
});

const next = [
  ['another User', 'b'],
  ['nobody', null],
] as const;

describe.each(next)('%s is signed in by the time of the upload', (_, id) => {
  it('stores no Listing photo', async () => {
    const compressing = deferred<string>();
    mocks.compressPhoto.mockReturnValue(compressing.promise);
    const onChange = vi.fn();
    await render(
      createElement(CoverPhotoPicker, {
        images: [],
        onChange,
        onUploadStart: () => () => {},
        isSaving: false,
      }),
    );
    await pick(photo('one.png'));
    mocks.userId = id;
    await act(async () => compressing.resolve(DATA_URL));
    await settle();

    expect(mocks.uploads).toEqual([]);
    expect(onChange).not.toHaveBeenCalled();
  });

  it('stores no Static PromptPay QR', async () => {
    const resizing = deferred<{ toDataURL: () => string }>();
    mocks.resizeQr.mockReturnValue(resizing.promise);
    const onChange = vi.fn();
    await render(
      createElement(PromptPayQrUploader, {
        value: null,
        onChange,
        onUploadStart: () => () => {},
        isSaving: false,
      }),
    );
    await pick(photo('qr.png'));
    mocks.userId = id;
    await act(async () => resizing.resolve({ toDataURL: () => DATA_URL }));
    await settle();

    expect(mocks.uploads).toEqual([]);
    expect(onChange).not.toHaveBeenCalled();
  });

  it('stores no replacement Transfer Slip and shows no message', async () => {
    const compressing = deferred<{ blob: Blob; filename: string }>();
    mocks.compressSlip.mockReturnValue(compressing.promise);
    await render(
      createElement(SlipCheckPanel, {
        booking: {
          id: 'bk1',
          slipCheck: { status: 'mismatch', reason: null },
        } as never,
        checking: false,
        queued: false,
        onReplaced: vi.fn(),
      }),
    );
    await pick(photo('slip.png'));
    mocks.userId = id;
    await act(async () =>
      compressing.resolve({
        blob: new Blob(['x'], { type: 'image/png' }),
        filename: 'slip.png',
      }),
    );
    await settle();

    expect(mocks.uploads).toEqual([]);
    expect(mocks.rpc).not.toHaveBeenCalled();
    expect(container.textContent).not.toMatch(
      /sign in|Could not (upload|replace)/i,
    );
  });

  it('stores no Transfer Slip and makes no Booking at checkout', async () => {
    mocks.userId = id;
    const result = await createSupabaseBookingActions().createPaid({
      ownerId: 'a',
      slip: { blob: new Blob(['x'], { type: 'image/png' }), filename: 's.png' },
      sessionId: 's1',
      adults: 1,
      youths: 0,
      guestName: 'A',
      guestContact: '0810000000',
    });

    expect(result.failedAt).toBe('upload');
    expect(mocks.uploads).toEqual([]);
    expect(mocks.rpc).not.toHaveBeenCalled();
  });
});

it('checks each of several photos', async () => {
  mocks.onUpload = () => {
    mocks.userId = 'b';
  };
  await render(
    createElement(CoverPhotoPicker, {
      images: [],
      onChange: vi.fn(),
      onUploadStart: () => () => {},
      isSaving: false,
    }),
  );
  await pick(photo('one.png'), photo('two.png'), photo('three.png'));

  expect(mocks.uploads).toEqual([expect.stringMatching(/^a\//)]);
});

describe('a Listing save with an inline image', () => {
  const input = (extra: Partial<HostListingInput>): HostListingInput => ({
    ownerId: 'a',
    title: 'Pottery',
    category: 'Craft',
    neighborhood: 'Ari',
    meetingPoint: 'Gate',
    price: 0,
    durationHours: 2,
    maxGroupSize: 6,
    cancellationPolicy: 'free_24h',
    images: [],
    about: { intro: 'Hi', steps: [], included: [], goodToKnow: [] },
    status: 'paused',
    ...extra,
  });
  const inline: Array<[string, Partial<HostListingInput>]> = [
    ['photo', { images: [{ url: DATA_URL, alt: '' }] }],
    ['Static PromptPay QR', { promptPayQr: { qrImageUrl: DATA_URL } }],
  ];
  // An Admin passes RLS, so the service is the only check
  const database = (userId: string) =>
    recordingClient((call) => {
      if (call.target === 'from:studios') return ok({ id: 's1' });
      if (call.target !== 'from:listings') return ok([]);
      if (call.ops.some(([op]) => op === 'insert' || op === 'update')) {
        return fail('stop after the write');
      }
      return ok({ id: 'l1', status: 'paused' });
    }, userId);
  const withStorage = (client: object) =>
    Object.assign(client, {
      storage: {
        from: () => ({
          upload: async (path: string) => {
            mocks.uploads.push(path);
            return { error: null };
          },
          getPublicUrl: (path: string) => ({ data: { publicUrl: path } }),
        }),
      },
    });
  const writes = (calls: ReturnType<typeof database>['calls']) =>
    calls.flatMap((call) =>
      call.ops.filter(([op]) => ['insert', 'update', 'delete'].includes(op)),
    );
  const save = {
    create: (value: HostListingInput, client: never) =>
      createListingWithSessions(value, { client }),
    update: (value: HostListingInput, client: never) =>
      updateListingWithSessions('l1', value, { client }),
  };

  describe.each(Object.entries(save))('%s', (_, run) => {
    it.each(inline)(
      'does not upload or write a %s for another User',
      async (_kind, extra) => {
        const { client, calls } = database('b');
        const result = await run(input(extra), withStorage(client) as never);

        expect(result.error).toMatch(/^Please sign in/);
        expect(mocks.uploads).toEqual([]);
        expect(writes(calls)).toEqual([]);
      },
    );

    it('does not write when the User changes during the upload', async () => {
      const { client, calls } = database('a');
      const getSession = vi.mocked(client.auth.getSession);
      const changing = withStorage(client);
      changing.storage.from = () => ({
        upload: async (path: string) => {
          mocks.uploads.push(path);
          getSession.mockResolvedValue({
            data: { session: { user: { id: 'b' } } },
            error: null,
          } as never);
          return { error: null };
        },
        getPublicUrl: (path: string) => ({ data: { publicUrl: path } }),
      });
      await run(input(inline[0][1]), changing as never);

      expect(mocks.uploads).toHaveLength(1);
      expect(writes(calls)).toEqual([]);
    });
  });

  describe.each(Object.entries(save))('%s with no inline image', (_, run) => {
    it.each(next)('writes nothing when %s is signed in', async (_who, id) => {
      const { client, calls } = database(id as string);
      const result = await run(input({}), client as never);

      expect(result.error).toMatch(/^Please sign in/);
      expect(writes(calls)).toEqual([]);
    });
  });

  it('keeps the Listing out of the next User’s Studio', async () => {
    // The User changes before the Studio read, so the Studio found is B's
    const { client, calls } = database('b');
    const result = await createListingWithSessions(input({}), {
      client: client as never,
    });

    expect(result).toEqual({
      listing: null,
      error: 'Please sign in to save your listing.',
    });
    expect(calls.map((call) => call.target)).toEqual(['from:studios']);
  });

  it('does not write when the User changes during a read', async () => {
    const { client, calls } = database('a');
    const read = vi.mocked(client.from).getMockImplementation()!;
    vi.mocked(client.from).mockImplementation((table) => {
      if (String(table) === 'sessions') {
        vi.mocked(client.auth.getSession).mockResolvedValue({
          data: { session: { user: { id: 'b' } } },
          error: null,
        } as never);
      }
      return read(table);
    });
    const result = await updateListingWithSessions('l1', input({}), {
      client: client as never,
    });

    expect(result.error).toBe('Please sign in to save your listing.');
    expect(writes(calls)).toEqual([]);
  });
});
