import { beforeEach, describe, expect, it, vi } from 'vitest';

const decodeSlipQrText = vi.fn();
const parseSlipQr = vi.fn();
const readSuccess = vi.fn();
const post = vi.fn();
const fetchFeatureFlags = vi.fn();

vi.mock('../../src/lib/supabase', () => ({ supabase: null }));
vi.mock('../../src/utils/slipQr', () => ({ decodeSlipQrText, parseSlipQr }));
vi.mock('../../src/lib/notificationApi', () => ({
  createApiClient: () => ({
    api: { bookings: { ':id': { 'verify-slip': { $post: post } } } },
  }),
  readSuccess,
}));
vi.mock('../../src/services/featureFlagsService', () => ({
  fetchFeatureFlags: (...args: unknown[]) => fetchFeatureFlags(...args),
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
  fetchFeatureFlags.mockReset();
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

describe('runSlipGate', () => {
  beforeEach(() => {
    decodeSlipQrText.mockResolvedValue('qr');
    parseSlipQr.mockReturnValue({ transRef: 'REF1' });
  });

  it('fails with no_qr when no reference can be read', async () => {
    const { runSlipGate } = await load();
    decodeSlipQrText.mockResolvedValue(null);
    expect(
      await runSlipGate(image, dbClient({ data: false, error: null })),
    ).toEqual({
      ok: false,
      reason: 'no_qr',
      transRef: null,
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
    fetchFeatureFlags.mockResolvedValue({
      'ai-schedule-import': false,
      'slip-check': enabled,
    });
  }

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
