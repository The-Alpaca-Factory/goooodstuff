import { beforeEach, describe, expect, it, vi } from 'vitest';

const decodeSlipQrText = vi.fn();
const parseSlipQr = vi.fn();
const readSuccess = vi.fn();
const post = vi.fn();

vi.mock('../../src/lib/supabase', () => ({ supabase: null }));
vi.mock('../../src/utils/slipQr', () => ({ decodeSlipQrText, parseSlipQr }));
vi.mock('../../src/lib/notificationApi', () => ({
  createApiClient: () => ({
    api: { bookings: { ':id': { 'verify-slip': { $post: post } } } },
  }),
  readSuccess,
}));

type Service = typeof import('../../src/services/slipCheckService');

async function load(): Promise<Service> {
  vi.resetModules();
  return import('../../src/services/slipCheckService');
}

const image = new Blob(['x']);

function dbClient(rpcResult: { data: unknown; error: unknown }) {
  return { rpc: vi.fn().mockResolvedValue(rpcResult) } as never;
}

beforeEach(() => {
  vi.unstubAllGlobals();
  decodeSlipQrText.mockReset();
  parseSlipQr.mockReset();
  readSuccess.mockReset();
  post.mockReset();
});

describe('readSlipRef', () => {
  it('returns the parsed transRef', async () => {
    const { readSlipRef } = await load();
    decodeSlipQrText.mockResolvedValue('qr');
    parseSlipQr.mockReturnValue({ transRef: 'REF1' });
    expect(await readSlipRef(image)).toBe('REF1');
  });

  it('returns null when no QR text is found', async () => {
    const { readSlipRef } = await load();
    decodeSlipQrText.mockResolvedValue(null);
    expect(await readSlipRef(image)).toBeNull();
    expect(parseSlipQr).not.toHaveBeenCalled();
  });

  it('returns null when the QR text does not parse', async () => {
    const { readSlipRef } = await load();
    decodeSlipQrText.mockResolvedValue('qr');
    parseSlipQr.mockReturnValue(null);
    expect(await readSlipRef(image)).toBeNull();
  });
});

describe('isSlipCheckEnabled', () => {
  it('is true only when the status body says enabled: true, and caches the answer', async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValue({ ok: true, json: async () => ({ enabled: true }) });
    vi.stubGlobal('fetch', fetchMock);
    const { isSlipCheckEnabled } = await load();
    expect(await isSlipCheckEnabled()).toBe(true);
    expect(await isSlipCheckEnabled()).toBe(true);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(fetchMock).toHaveBeenCalledWith('/api/slip-check/status');
  });

  it('is false for a truthy non-true value', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue({
        ok: true,
        json: async () => ({ enabled: 'yes' }),
      }),
    );
    const { isSlipCheckEnabled } = await load();
    expect(await isSlipCheckEnabled()).toBe(false);
  });

  it('is false for a non-ok response', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue({ ok: false }));
    const { isSlipCheckEnabled } = await load();
    expect(await isSlipCheckEnabled()).toBe(false);
  });

  it('is false when the request fails', async () => {
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new Error('offline')));
    const { isSlipCheckEnabled } = await load();
    expect(await isSlipCheckEnabled()).toBe(false);
  });
});

describe('runSlipGate', () => {
  beforeEach(() => {
    decodeSlipQrText.mockResolvedValue('qr');
    parseSlipQr.mockReturnValue({ transRef: 'REF1' });
  });

  it('fails with no_qr when no reference can be read', async () => {
    const { runSlipGate } = await load();
    decodeSlipQrText.mockResolvedValue(null);
    expect(await runSlipGate(image, null)).toEqual({
      ok: false,
      reason: 'no_qr',
      transRef: null,
    });
  });

  it('passes with the hint when there is no client', async () => {
    const { runSlipGate } = await load();
    expect(await runSlipGate(image, null)).toEqual({
      ok: true,
      transRef: 'REF1',
    });
  });

  it('passes when the reference is not in use', async () => {
    const { runSlipGate } = await load();
    const client = dbClient({ data: false, error: null });
    expect(await runSlipGate(image, client)).toEqual({
      ok: true,
      transRef: 'REF1',
    });
    expect((client as { rpc: unknown }).rpc).toHaveBeenCalledWith(
      'slip_ref_in_use',
      {
        p_trans_ref: 'REF1',
      },
    );
  });

  it('fails with in_use when the reference is already used', async () => {
    const { runSlipGate } = await load();
    expect(
      await runSlipGate(image, dbClient({ data: true, error: null })),
    ).toEqual({
      ok: false,
      reason: 'in_use',
      transRef: 'REF1',
    });
  });

  it('passes when the lookup errors', async () => {
    const { runSlipGate } = await load();
    expect(
      await runSlipGate(
        image,
        dbClient({ data: null, error: { message: 'x' } }),
      ),
    ).toEqual({ ok: true, transRef: 'REF1' });
  });
});

describe('requestSlipCheck', () => {
  const client = {} as never;

  function enable(enabled: boolean) {
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue({ ok: true, json: async () => ({ enabled }) }),
    );
  }

  it('returns false with no client', async () => {
    const { requestSlipCheck } = await load();
    expect(await requestSlipCheck('b1', null)).toBe(false);
  });

  it('returns false and does not post when the check is off', async () => {
    enable(false);
    const { requestSlipCheck } = await load();
    expect(await requestSlipCheck('b1', client)).toBe(false);
    expect(post).not.toHaveBeenCalled();
  });

  it('posts the booking id and returns true when queued', async () => {
    enable(true);
    post.mockResolvedValue({});
    readSuccess.mockResolvedValue({ queued: true });
    const { requestSlipCheck } = await load();
    expect(await requestSlipCheck('b1', client)).toBe(true);
    expect(post.mock.calls[0][0]).toEqual({ param: { id: 'b1' } });
  });

  it('returns false when the body is not queued', async () => {
    enable(true);
    post.mockResolvedValue({});
    readSuccess.mockResolvedValue({ queued: false });
    const { requestSlipCheck } = await load();
    expect(await requestSlipCheck('b1', client)).toBe(false);
  });

  it('returns false when the request throws', async () => {
    enable(true);
    post.mockRejectedValue(new Error('boom'));
    const { requestSlipCheck } = await load();
    expect(await requestSlipCheck('b1', client)).toBe(false);
  });
});
