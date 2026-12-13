import { describe, expect, it, vi } from 'vitest';
import { captureWorkerEvent } from '../../../worker/analytics';
import type { Env } from '../../../worker/types';

const env = {
  POSTHOG_KEY: 'phc_test',
  ENVIRONMENT: 'dev',
  RELEASE: 'abc123',
} as Env;

describe('worker analytics', () => {
  it('sends an anonymous event with environment and release', () => {
    const doFetch = vi.fn(async () => new Response('{}'));
    const ctx = { waitUntil: vi.fn() };
    captureWorkerEvent(
      env,
      ctx,
      'slip_checked',
      { status: 'passed', raw_code: '200200', provider: 'slip2go' },
      doFetch as typeof fetch,
    );
    expect(ctx.waitUntil).toHaveBeenCalledTimes(1);
    const [url, init] = doFetch.mock.calls[0] as unknown as [
      string,
      RequestInit,
    ];
    expect(url).toBe('https://eu.i.posthog.com/capture/');
    const body = JSON.parse(init.body as string);
    expect(body).toMatchObject({
      api_key: 'phc_test',
      event: 'slip_checked',
      distinct_id: 'goooodstuff-worker',
      properties: {
        status: 'passed',
        raw_code: '200200',
        provider: 'slip2go',
        environment: 'dev',
        release: 'abc123',
        $process_person_profile: false,
      },
    });
  });

  it('does nothing without a key', () => {
    const doFetch = vi.fn();
    captureWorkerEvent({} as Env, undefined, 'slip_checked', {}, doFetch);
    expect(doFetch).not.toHaveBeenCalled();
  });

  it('never throws when fetch throws', () => {
    const doFetch = vi.fn(() => {
      throw new Error('offline');
    });
    expect(() =>
      captureWorkerEvent(env, undefined, 'slip_checked', {}, doFetch),
    ).not.toThrow();
  });
});
