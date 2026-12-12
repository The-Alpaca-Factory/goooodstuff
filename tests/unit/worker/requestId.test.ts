import { afterEach, describe, expect, it, vi } from 'vitest';
import { log } from '../../../worker/log';
import { requestIdFor, runWithRequestId } from '../../../worker/requestId';

afterEach(() => vi.restoreAllMocks());

function logged(fn: () => void) {
  const spy = vi.spyOn(console, 'info').mockImplementation(() => {});
  fn();
  return JSON.parse(spy.mock.calls[0][0] as string);
}

describe('request ID', () => {
  it('uses the cf-ray header', () => {
    const req = new Request('https://x.test/', {
      headers: { 'cf-ray': '8a1b2c3d4e5f-BKK' },
    });
    expect(requestIdFor(req)).toBe('8a1b2c3d4e5f-BKK');
  });

  it('falls back to a random id without cf-ray', () => {
    expect(requestIdFor(new Request('https://x.test/'))).toMatch(
      /^[0-9a-f-]{36}$/,
    );
  });

  it('adds the request ID to every log line in the request', () => {
    const line = logged(() =>
      runWithRequestId('ray-1', async () => log('info', 'hello', { a: 1 })),
    );
    expect(line).toEqual({ message: 'hello', requestId: 'ray-1', a: 1 });
  });

  it('keeps the ID across await', async () => {
    const spy = vi.spyOn(console, 'warn').mockImplementation(() => {});
    await runWithRequestId('ray-2', async () => {
      await Promise.resolve();
      log('warn', 'later');
    });
    expect(JSON.parse(spy.mock.calls[0][0] as string).requestId).toBe('ray-2');
  });
});
