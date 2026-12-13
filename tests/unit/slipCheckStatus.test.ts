import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('../../src/lib/supabase', () => ({ supabase: null }));
vi.mock('../../src/utils/slipQr', () => ({
  decodeSlipQrText: vi.fn(),
  parseSlipQr: vi.fn(),
}));

async function load() {
  vi.resetModules();
  return import('../../src/services/slipCheckService');
}

function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

function requestOf(call: unknown[]) {
  const [input, init] = call as [string | URL | Request, RequestInit?];
  const url = input instanceof Request ? input.url : String(input);
  const method = (
    init?.method ?? (input instanceof Request ? input.method : 'GET')
  ).toUpperCase();
  const headers = new Headers(
    init?.headers ?? (input instanceof Request ? input.headers : undefined),
  );
  return { url, method, headers };
}

beforeEach(() => {
  vi.unstubAllGlobals();
});

describe('isSlipCheckEnabled (browser)', () => {
  it('is true when the status body says enabled: true', async () => {
    const fetchMock = vi.fn().mockResolvedValue(json({ enabled: true }));
    vi.stubGlobal('fetch', fetchMock);
    const { isSlipCheckEnabled } = await load();
    expect(await isSlipCheckEnabled()).toBe(true);
    const req = requestOf(fetchMock.mock.calls[0]);
    expect(new URL(req.url, 'http://localhost').pathname).toBe(
      '/api/slip-check/status',
    );
    expect(req.method).toBe('GET');
    expect(req.headers.has('Authorization')).toBe(false);
  });

  it('is false for a truthy non-true value', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(json({ enabled: 'yes' })));
    const { isSlipCheckEnabled } = await load();
    expect(await isSlipCheckEnabled()).toBe(false);
  });

  it('is false for a non-OK response', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(json({}, 500)));
    const { isSlipCheckEnabled } = await load();
    expect(await isSlipCheckEnabled()).toBe(false);
  });

  it('is false when the request fails', async () => {
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new Error('offline')));
    const { isSlipCheckEnabled } = await load();
    expect(await isSlipCheckEnabled()).toBe(false);
  });

  it('reuses one cached promise across calls', async () => {
    const fetchMock = vi.fn().mockResolvedValue(json({ enabled: true }));
    vi.stubGlobal('fetch', fetchMock);
    const { isSlipCheckEnabled } = await load();
    const first = isSlipCheckEnabled();
    expect(isSlipCheckEnabled()).toBe(first);
    await first;
    expect(await isSlipCheckEnabled()).toBe(true);
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });
});
