import { describe, expect, it, vi } from 'vitest';
import {
  buildExceptionEvent,
  reportError,
} from '../../../worker/errorTracking';
import { runWithRequestId } from '../../../worker/requestId';
import type { Env } from '../../../worker/types';

const env = {
  POSTHOG_KEY: 'phc_test',
  ENVIRONMENT: 'dev',
  RELEASE: 'abc123',
} as Env;

describe('worker error reporting', () => {
  it('sends a scrubbed $exception event with environment, release and request ID', async () => {
    const doFetch = vi.fn(async () => new Response('{}'));
    const ctx = { waitUntil: vi.fn() };
    runWithRequestId('ray-9', () =>
      reportError(
        env,
        ctx,
        new Error('failed for a@b.com 081-234-5678 at /cb#access_token=zzz'),
        doFetch as typeof fetch,
      ),
    );
    expect(ctx.waitUntil).toHaveBeenCalledTimes(1);
    const [url, init] = doFetch.mock.calls[0] as unknown as [
      string,
      RequestInit,
    ];
    expect(url).toBe('https://eu.i.posthog.com/capture/');
    const body = JSON.parse(init.body as string);
    expect(body.event).toBe('$exception');
    expect(body.api_key).toBe('phc_test');
    expect(body.properties).toMatchObject({
      environment: 'dev',
      release: 'abc123',
      request_id: 'ray-9',
    });
    const value = body.properties.$exception_list[0].value;
    expect(value).toBe('failed for [redacted] [redacted] at /cb');
  });

  it('parses stack frames and names anonymous ones, which PostHog requires', () => {
    const err = new Error('x');
    err.stack = 'Error: x\n    at handler (index.js:10:5)\n    at index.js:3:1';
    const frames = buildExceptionEvent(env, err, undefined).properties
      .$exception_list[0].stacktrace.frames;
    expect(frames).toEqual([
      {
        filename: 'index.js',
        lineno: 3,
        colno: 1,
        function: '?',
        platform: 'javascript',
      },
      {
        filename: 'index.js',
        lineno: 10,
        colno: 5,
        function: 'handler',
        platform: 'javascript',
      },
    ]);
  });

  it('does nothing without a key', () => {
    const doFetch = vi.fn();
    reportError({} as Env, { waitUntil: vi.fn() }, new Error('x'), doFetch);
    expect(doFetch).not.toHaveBeenCalled();
  });
});
