import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import worker from '../../../worker/index';
import { withRobotsRule } from '../../../worker/robots';

const header = (
  environment: string | undefined,
  path: string,
  type = 'text/html; charset=utf-8',
) =>
  withRobotsRule(
    new Request(`https://example.test${path}`),
    { ENVIRONMENT: environment },
    new Response('x', { headers: { 'Content-Type': type } }),
  ).headers.get('x-robots-tag');

describe('the robots rule', () => {
  it.each([undefined, '', 'dev', 'preview', 'Production'])(
    'closes every page when ENVIRONMENT is %j',
    (environment) => {
      for (const path of ['/', '/discover', '/listings/a', '/bookings']) {
        expect(header(environment, path)).toBe('noindex');
      }
    },
  );

  it('closes only the date step in production', () => {
    for (const path of ['/', '/discover', '/listings/a', '/listings/book']) {
      expect(header('production', path), path).toBeNull();
    }
    for (const path of [
      '/listings/a/book',
      '/listings/a/book/',
      '/activity/a/book',
    ]) {
      expect(header('production', path), path).toBe('noindex');
    }
  });

  it('leaves what is not a page', () => {
    expect(header('dev', '/api/health', 'application/json')).toBeNull();
  });

  it('covers the plain app shell', async () => {
    const env = {
      ASSETS: {
        fetch: async () =>
          new Response('<html></html>', {
            headers: { 'Content-Type': 'text/html' },
          }),
      },
    };
    const res = await worker.fetch(
      new Request('https://example.test/bookings') as never,
      env as never,
      { waitUntil: () => {} } as never,
    );
    expect(res.headers.get('x-robots-tag')).toBe('noindex');
  });

  it('lets crawlers read the date step', () => {
    const robots = readFileSync('public/robots.txt', 'utf8');
    expect(robots).not.toContain('/book\n');
    expect(robots).toContain('Disallow: /listings/*/review');
    expect(robots).toContain('Disallow: /bookings');
  });
});
